import React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import Timer from './Timer';
import { dbs } from '../../dbs';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { dialogTitled } from '../SessionEditor/SessionEditor.testSupport';
import {
    CATPPUCCIN_LATTE_THEME_ID,
    DARK_THEME_ID,
    LIGHT_THEME_ID,
    ROSE_PINE_MAIN_THEME_ID,
    lightTokens,
} from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
import { scaleMs, timeScale } from '../../../config';
import { DEFAULT_SOUND_URL, soundUrl } from '../../sound';
import { announceWindowHideIntent } from '../windowHideIntent';
import { mockKanbanLayout, resetKanbanLayout } from '../Kanban/Kanban.testSupport';
import { setActiveLanguage, t } from '../../i18n';

/**
 * echarts renders through canvas, which jsdom does not implement. That is the
 * one boundary left here; the timer's own chart wrappers run for real.
 */
jest.mock('echarts-for-react', () => ({ __esModule: true, default: () => null }));
/**
 * `antd/es/progress/Circle` is ESM; Jest's CommonJS runtime cannot load it, so
 * the ring cannot render here -- an environment boundary like canvas, not a
 * stand-in for behaviour. The switch is what the inner-boundary test uses to
 * make one child throw.
 */
let mockProgressThrows = false;
jest.mock('./Progress', () => ({
    __esModule: true,
    default: ({ children }: any) => {
        if (mockProgressThrows) {
            throw new Error('progress exploded');
        }
        return <div>{children}</div>;
    },
}));

const api = {
    onTrayAction: jest.fn(),
    onWindowQuitBlocked: jest.fn(),
    setTrayMenu: jest.fn(),
    setTrayImage: jest.fn(),
    setTrayTooltip: jest.fn(),
    setUnconfirmedSession: jest.fn(),
    notify: jest.fn(),
    focusOnWindow: jest.fn(),
    /** What the real `Monitor` samples its record from. */
    activeWin: jest.fn(),
    platform: 'win32',
};

/** One sample of the real activity monitor. */
const activeWindow = {
    title: 'Editor',
    id: 1,
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    memoryUsage: 0,
    owner: { name: 'editor.exe', path: '/editor.exe', processId: 1 },
};

/**
 * The tray icon is drawn on a canvas that jsdom does not implement, and jsdom
 * never loads an image. Both gaps are filled below: the drawing calls are
 * recorded and `toDataURL` returns them, so a test can read what the main
 * process was handed (idle app icon / countdown text / session fruit) instead
 * of counting how often the icon builder ran. Everything above the canvas --
 * the DPI scale factor, the branch that picks the drawing -- is the real one.
 */
const trayDrawing = new WeakMap<HTMLCanvasElement, string[]>();
let originalImageSrc: PropertyDescriptor | undefined;
let originalNaturalWidth: PropertyDescriptor | undefined;
let originalNaturalHeight: PropertyDescriptor | undefined;

/** Lets one test make the next `sessionDB.find` fail. */
let failNextSessionFind = false;
let dbRequestSpy: jest.SpyInstance;
let realDbRequest: (name: string, operation: string, args?: unknown[]) => Promise<unknown>;

/** The listener the main process would call when it refuses a quit. */
let quitBlockedListener: (() => void) | undefined;

interface PlayedAudio {
    src: string;
    volume: number;
    play: jest.Mock;
    pause: jest.Mock;
    addEventListener: jest.Mock;
}

/** Every audio element the page created, in playback order. */
let played: PlayedAudio[] = [];
/** Makes every `play()` reject, as a missing or undecodable file would. */
let playbackFails = false;
let originalAudio: typeof Audio;

const boards = {
    b1: {
        _id: 'b1',
        name: 'Board One',
        focusedList: 'l1',
        lists: ['l1'],
        doneList: 'l2',
        spentHours: 0,
        description: '',
        relatedSessions: [],
    },
};

/** The lists the real board renders in the sider. */
const lists = {
    l1: { _id: 'l1', title: 'Todo', cards: [] },
    l2: { _id: 'l2', title: 'Done', cards: [] },
};

const baseTimer = {
    isFocusing: true,
    isRunning: false,
    sessionEnding: false,
    targetTime: undefined as number | undefined,
    leftTime: undefined as number | undefined,
    iBreak: 0,
    minimize: false,
    compact: false,
    inTray: false,
    boardId: 'b1' as string | undefined,
    focusDuration: 25 * 60,
    restDuration: 5 * 60,
    longBreakDuration: 15 * 60,
    minFinishDuration: 0,
    warnBeforeFocusStart: false,
    warnBeforeStop: false,
    returnToTimerOnSessionEnd: true,
    openWindowOnSessionEnd: false,
    screenShotInterval: undefined,
    workSoundPath: undefined as string | undefined,
    workSoundEnabled: true,
    shortBreakSoundPath: undefined as string | undefined,
    shortBreakSoundEnabled: true,
    longBreakSoundPath: undefined as string | undefined,
    longBreakSoundEnabled: true,
    soundVolume: 0.5,
    desktopNotification: true,
    followSystemTheme: false,
    themeId: LIGHT_THEME_ID,
    lightThemeId: LIGHT_THEME_ID,
    darkThemeId: DARK_THEME_ID,
    chosenRecord: undefined,
    distractingList: [],
};

const actionNames = [
    'setTimerManager',
    'setMinimize',
    'setCompact',
    'setThemeId',
    'setFollowSystemTheme',
    'setBoardId',
    'setChosenRecord',
    'setWarnBeforeFocusStart',
    'setWarnBeforeStop',
    'startTimer',
    'pauseTimer',
    'continueTimer',
    'stopTimer',
    'setSessionEnding',
    'extendCurrentSession',
    'switchFocusRestMode',
    'changeAppTab',
    'switchToKanban',
    'timerFinished',
];

const makeActions = () =>
    Object.fromEntries(actionNames.map((name) => [name, jest.fn()])) as Record<string, jest.Mock>;

/**
 * The controls inside the page (the board selector, the help button) read
 * from the store, so the page needs a provider even though `Timer` itself
 * takes everything through props. The identity reducer keeps the seeded state
 * as-is: these tests are about what the page renders, not what it stores.
 */
const makeStore = (kanbanOverrides: any = {}) =>
    createStore(
        (value: any) => value,
        {
            timer: { boardId: undefined },
            kanban: { boards, lists, cards: {}, ...kanbanOverrides },
        } as any,
        applyMiddleware(thunk) as any
    );

/** The page with the providers the app gives it: real feedback and a store. */
const TimerHarness = ({ store, props, timerRef }: any) => (
    <AntdApp>
        <FeedbackContextBridge />
        <Provider store={store}>
            <Timer {...props} ref={timerRef} />
        </Provider>
    </AntdApp>
);

const renderTimer = async (
    timerOverrides: any = {},
    kanbanOverrides: any = {},
    propOverrides: any = {}
) => {
    const actions = makeActions();
    const props: any = {
        timer: { ...baseTimer, ...timerOverrides },
        kanban: { boards, lists: {}, cards: {}, ...kanbanOverrides },
        ...actions,
        ...propOverrides,
    };
    const ref = React.createRef<Timer>();
    const store = makeStore(kanbanOverrides);
    let view: any;
    await act(async () => {
        view = render(<TimerHarness store={store} props={props} timerRef={ref} />);
    });
    return { ...view, ref, actions, props, store };
};

const rerenderTimer = async (view: any, props: any) => {
    await act(async () => {
        view.rerender(<TimerHarness store={view.store} props={props} timerRef={view.ref} />);
    });
};

/**
 * The stats panel is open iff both chart sections are rendered. Their
 * headings are what the user reads; the chart engines behind them are not
 * part of the question.
 */
const expectStatsPanel = (view: any, open: boolean): void => {
    for (const heading of ['Time Spent', 'Word Cloud']) {
        const visible = view.queryByText(heading) !== null;
        expect({ heading, visible }).toEqual({ heading, visible: open });
    }
};

/** Opens the stats panel through the button the user clicks. */
const openStatsPanel = async (view: any): Promise<void> => {
    await act(async () => {
        fireEvent.click(view.getByRole('button', { name: t('timer.controls.todayStats') }));
    });
};

/** Answers the real stop confirmation the way the user clicks it. */
const answerStopDialog = (
    button: 'Stop' | 'Cancel',
    options: { dontRemind?: boolean } = {}
): void => {
    const dialog = dialogTitled('Stop this focus session?');
    if (options.dontRemind) {
        fireEvent.click(within(dialog).getByRole('checkbox', { name: "Don't remind me again" }));
    }
    fireEvent.click(within(dialog).getByRole('button', { name: button }));
};

/**
 * Runs one mini-mode focus session up to its ending mask, so the strip's
 * confirm buttons have a staged session to save.
 *
 * The record is built by the real monitor from real samples: the clock is
 * advanced by one interval so the sampler sees the window, and the test never
 * writes a record into a stub.
 */
const stageFinishedFocusSessionInMini = async () => {
    const view = await renderTimer({ minimize: true });

    await act(async () => {
        view.ref.current!.onStart();
        // Monitor.start() samples immediately and then once per second. This
        // second sample is what gives the record an app and a duration.
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
    });
    await act(async () => {
        await (view.ref.current as any).onFinishButtonClick();
    });
    // The page is driven by props: in the app the store raises the ending flag,
    // so this harness does the same instead of waiting for a real store round
    // trip. Without it the strip keeps its transport controls, and the confirm
    // buttons do not exist.
    await rerenderTimer(view, {
        ...view.props,
        timer: { ...view.props.timer, sessionEnding: true },
    });

    return view;
};

/** The src of every tray icon the main process was handed, in order. */
const trayIcons = () => api.setTrayImage.mock.calls.map(([icon]: any[]) => String(icon?.src));

/**
 * Writes one session row through the renderer's real database bridge, the
 * same path `getTodaySessions` reads it back from.
 *
 * The default start time sits a minute after the current instant on purpose.
 * "Today" is a half-open range (`todayStart < startTime < tomorrowStart`), and
 * the fake clock starts at UTC midnight: a row written at exactly `Date.now()`
 * falls on the lower bound and is excluded in UTC, while a machine at UTC+8
 * sees it an hour inside the range. The suite must not pass or fail on the
 * timezone of the machine running it.
 */
let sessionSeq = 0;
const insertSession = (overrides: any = {}) =>
    dbs.sessionDB.insert({
        _id: `session-${(sessionSeq += 1)}`,
        startTime: Date.now() + 60_000,
        boardId: 'b1',
        spentTimeInHour: 0.25,
        switchTimes: 0,
        apps: {},
        switchActivities: [],
        stayTimeInSecond: [],
        ...overrides,
    } as any);

/** How many day-list reads have reached the database bridge so far. */
const sessionFinds = () =>
    dbRequestSpy.mock.calls.filter(
        ([name, operation]) => name === 'sessionDB' && operation === 'find'
    ).length;

/** The accessible name of a dot for a session starting at `startTime`. */
const dotName = (startTime: number) => {
    const date = new Date(startTime);
    return [date.getHours(), date.getMinutes()]
        .map((part) => String(part).padStart(2, '0'))
        .join(':');
};

/** Lets the confirmation debounce run and flushes its awaits. */
const confirmFromMiniStrip = async (button: HTMLElement) => {
    await act(async () => {
        fireEvent.click(button);
        jest.advanceTimersByTime(100);
        await Promise.resolve();
    });
};

/**
 * A session that expired one millisecond before the page mounted.
 * `countdownSeconds` rounds to the nearest second, so "ends in 1ms" still reads
 * 0 seconds left on the first tick at 1x -- only the development 120x scale
 * made it negative there. Already expired, it ends on the first tick whatever
 * `timeScale()` is.
 */
const justExpired = () => Date.now() - 1;

/** jsdom implements neither canvas nor image loading; the tray icon needs both. */
beforeAll(() => {
    originalImageSrc = Object.getOwnPropertyDescriptor(window.HTMLImageElement.prototype, 'src');
    originalNaturalWidth = Object.getOwnPropertyDescriptor(
        window.HTMLImageElement.prototype,
        'naturalWidth'
    );
    originalNaturalHeight = Object.getOwnPropertyDescriptor(
        window.HTMLImageElement.prototype,
        'naturalHeight'
    );
    Object.defineProperty(window.HTMLImageElement.prototype, 'src', {
        configurable: true,
        get: () => '',
        set(this: HTMLImageElement) {
            // jsdom never fetches an image, so `makeIcon` would wait forever.
            this.dispatchEvent(new Event('load'));
        },
    });
    Object.defineProperty(window.HTMLImageElement.prototype, 'naturalWidth', {
        configurable: true,
        get: () => 16,
    });
    Object.defineProperty(window.HTMLImageElement.prototype, 'naturalHeight', {
        configurable: true,
        get: () => 16,
    });
});

afterAll(() => {
    if (originalImageSrc) {
        Object.defineProperty(window.HTMLImageElement.prototype, 'src', originalImageSrc);
    }
    if (originalNaturalWidth) {
        Object.defineProperty(
            window.HTMLImageElement.prototype,
            'naturalWidth',
            originalNaturalWidth
        );
    }
    if (originalNaturalHeight) {
        Object.defineProperty(
            window.HTMLImageElement.prototype,
            'naturalHeight',
            originalNaturalHeight
        );
    }
});

describe('Timer page', () => {
    beforeEach(async () => {
        jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
        // The real board in the sider virtualises its lists; jsdom reports
        // every box as 0x0 without this.
        mockKanbanLayout();
        mockProgressThrows = false;
        failNextSessionFind = false;
        api.onTrayAction.mockReturnValue(jest.fn());
        api.onWindowQuitBlocked.mockImplementation((listener: () => void) => {
            quitBlockedListener = listener;
            return jest.fn();
        });
        api.activeWin.mockResolvedValue(activeWindow);
        api.setTrayMenu.mockClear();
        api.setTrayImage.mockClear();
        api.setTrayTooltip.mockClear();
        api.setUnconfirmedSession.mockClear();
        api.notify.mockClear();
        api.focusOnWindow.mockClear();
        quitBlockedListener = undefined;
        played = [];
        playbackFails = false;
        originalAudio = window.Audio;
        // jsdom has no media stack. The fake records what the page asked to
        // play, which is the user-visible part of a reminder; `sound.ts` itself
        // runs for real, so the URL and the volume are the ones production
        // would use.
        (window as any).Audio = jest.fn((src: string) => {
            const audio: PlayedAudio = {
                src,
                volume: 1,
                play: jest.fn(() =>
                    playbackFails ? Promise.reject(new Error('decode failed')) : Promise.resolve()
                ),
                pause: jest.fn(),
                addEventListener: jest.fn(),
            };
            played.push(audio);
            return audio;
        });
        (window as any).api = { ...(window as any).api, ...api };

        // The canvas itself is the gap (no 2d context in jsdom). The calls the
        // icon builder makes are recorded, so `setTrayImage` receives an src
        // that says what was drawn.
        jest.spyOn(HTMLCanvasElement.prototype as any, 'getContext').mockImplementation(function (
            this: HTMLCanvasElement
        ) {
            const drawing: string[] = [];
            trayDrawing.set(this, drawing);
            return {
                fillStyle: '',
                font: '',
                textAlign: '',
                textBaseline: '',
                beginPath() {},
                closePath() {},
                fill() {},
                moveTo() {},
                lineTo() {},
                arc(_x: number, _y: number, _r: number, _start: number, end: number) {
                    // The progress wedge's end angle, so a test can tell which
                    // step of the tray dial was drawn.
                    drawing.push(`arc:${end.toFixed(4)}`);
                },
                arcTo() {},
                fillRect() {},
                clearRect() {},
                drawImage() {
                    drawing.push('image');
                },
                fillText(text: string) {
                    drawing.push(`text:${text}`);
                },
            };
        });
        jest.spyOn(HTMLCanvasElement.prototype as any, 'toDataURL').mockImplementation(function (
            this: HTMLCanvasElement
        ) {
            return `data:image/png;base64,${(trayDrawing.get(this) ?? []).join('|')}`;
        });

        // The day list runs against the in-memory database. Spy on the bridge
        // so one test can make the next read fail, and so "no query" can be
        // told apart from "a query that returned the same rows".
        realDbRequest = (window as any).api.dbRequest;
        dbRequestSpy = jest.spyOn((window as any).api, 'dbRequest');
        dbRequestSpy.mockImplementation(
            async (name: string, operation: string, args: unknown[]) => {
                if (name === 'sessionDB' && operation === 'find' && failNextSessionFind) {
                    failNextSessionFind = false;
                    throw new Error('db is down');
                }
                return realDbRequest(name, operation, args);
            }
        );
        await dbs.sessionDB.remove({}, { multi: true } as any);
    });

    afterEach(() => {
        (window as any).Audio = originalAudio;
        cleanup();
        jest.clearAllTimers();
        jest.useRealTimers();
        jest.restoreAllMocks();
        jest.clearAllMocks();
        resetKanbanLayout();
    });

    it('shows the configured focus and break durations while idle', async () => {
        const focus = await renderTimer();
        expect(focus.container.textContent).toContain('25:00');

        cleanup();
        const longBreak = await renderTimer({ isFocusing: false, iBreak: 0 });
        expect(longBreak.container.textContent).toContain('15:00');

        cleanup();
        const shortBreak = await renderTimer({ isFocusing: false, iBreak: 1 });
        expect(shortBreak.container.textContent).toContain('05:00');
    });

    it('counts down with wall time and repaints the tray icon', async () => {
        // The clock runs at `timeScale()` (120x in development, 1x in
        // production), and `targetTime` is wall time. Both sides are built from
        // `scaleMs` so the test asserts the same nominal values at any scale
        // and never asks the app config to bend to it.
        const { container } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });

        expect(container.textContent).toContain('10:00');

        await act(async () => {
            // One nominal minute of wall time.
            jest.advanceTimersByTime(scaleMs(60 * 1000));
        });

        expect(container.textContent).toContain('09:00');
        // The main process gets a drawn icon, and the drawing carries the new
        // minute -- not just "the builder was called".
        expect(trayIcons().some((src) => src.includes('text:09'))).toBe(true);
    });

    it('flips the displayed second as soon as it changes', async () => {
        // Regression: polling every 500ms pinned the flip to that grid's phase.
        // When the phase sat a few ms off a second boundary, one slow tick
        // flipped early and the next second hung (0.5s + 1.5s) -- the "speeds
        // up then slows down" the user reported. Aligned ticks flip only when
        // `countdownSeconds` changes value.
        const { container } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });
        expect(container.textContent).toContain('10:00');

        // Rounded to the nearest second: 599.5 nominal seconds left already
        // read 09:59, i.e. 500/scale ms of wall time after the start. The extra
        // 5ms of wall time let the tick armed on that boundary run at 1x and at
        // the dev scale; the old poll shows 10:00 at either point (its own grid
        // has not been reached yet at the dev scale).
        await act(async () => {
            jest.advanceTimersByTime(500 / timeScale() + 5);
        });
        expect(container.textContent).toContain('09:59');
    });

    it('freezes the countdown while paused and continues after resuming', async () => {
        // The chain re-arms itself on every tick, so it must also survive the
        // idle branch: pausing stops the text, resuming has to continue instead
        // of leaving the page stuck on the frozen value.
        const view = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });
        await act(async () => {
            jest.advanceTimersByTime(scaleMs(1000));
        });
        const running = view.container.textContent;
        expect(running).toContain('09:59');

        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, isRunning: false },
        });
        await act(async () => {
            jest.advanceTimersByTime(scaleMs(5000));
        });
        expect(view.container.textContent).toBe(running);

        await rerenderTimer(view, {
            ...view.props,
            timer: {
                ...view.props.timer,
                isRunning: true,
                // What `continueTimer` re-anchors on: the remainder the pause
                // froze at 09:59, counted from the resume moment.
                targetTime: Date.now() + scaleMs(599_000),
            },
        });
        // 600ms of wall time also covers the idle beat at the dev scale, where
        // one nominal second is only ~8ms; the exact value after resuming is
        // the pure helpers' business, this only needs the clock to move again.
        await act(async () => {
            jest.advanceTimersByTime(Math.max(scaleMs(2000), 600));
        });
        expect(view.container.textContent).not.toBe(running);
    });

    it('snaps the tray dial to a fixed step instead of the exact progress', async () => {
        // Regression: the dial used to be drawn at the exact percentage, so a
        // dial of a given size could not be told apart from a stalled one, and
        // the repaint was driven by the displayed minute (one step per 60s
        // whatever the session length).
        //
        // The session is `60 * timeScale()` nominal seconds, i.e. exactly 60
        // wall seconds, so `trayProgressSteps` always reaches its 30 step
        // ceiling whatever `DEBUG_TIME_SCALE` is -- the expectation below must
        // not depend on the test clock. 3.4% of the way is step 1 of that 30
        // step dial: end angle 2π/30 - π/2 (-1.3614), where drawing the exact
        // percentage would have put it at -1.3572.
        const focusDuration = 60 * timeScale();
        await renderTimer({
            isRunning: true,
            focusDuration,
            targetTime: Date.now() + scaleMs(focusDuration * 0.966 * 1000),
        });

        expect(trayIcons().some((src) => src.includes('arc:-1.3614'))).toBe(true);
    });

    it('shows pause while running and a start button while idle', async () => {
        const idle = await renderTimer();
        expect(
            idle.container.querySelector('#start-timer-button [aria-label="caret-right"]')
        ).not.toBeNull();
        expect(idle.container.querySelector('#start-timer-button [aria-label="pause"]')).toBeNull();

        cleanup();
        const running = await renderTimer({ isRunning: true, targetTime: Date.now() + 60000 });
        expect(
            running.container.querySelector('#start-timer-button [aria-label="pause"]')
        ).not.toBeNull();
        expect(running.container.querySelector('#more-timer-button')).toBeNull();
    });

    it('rebuilds the tray menu when the visible session state changes', async () => {
        const view = await renderTimer();
        const initialCalls = api.setTrayMenu.mock.calls.length;
        expect(initialCalls).toBeGreaterThan(0);

        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, isRunning: true },
        });

        expect(api.setTrayMenu.mock.calls.length).toBeGreaterThan(initialCalls);
    });

    it('shows the app name in the tray tooltip while idle', async () => {
        await renderTimer();

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Pomodoro Logger Enhanced');
    });

    it('shows the remaining minutes of a running focus session in the tray tooltip', async () => {
        await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Focus · 10 min left');
    });

    it('shows the frozen remainder of a paused session in the tray tooltip', async () => {
        await renderTimer({
            isRunning: false,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
            leftTime: scaleMs(5 * 60 * 1000),
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Focus paused · 5 min left');
    });

    it('names the short break it is running in the tray tooltip', async () => {
        await renderTimer({
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: Date.now() + scaleMs(3 * 60 * 1000),
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Short break · 3 min left');
    });

    it('names the session waiting for confirmation in the tray tooltip', async () => {
        await renderTimer({
            isFocusing: false,
            iBreak: 1,
            sessionEnding: true,
            targetTime: Date.now() - 1,
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith(
            'Short break finished · awaiting confirmation'
        );
    });

    it('advances the tray tooltip by the displayed minute', async () => {
        await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });
        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Focus · 10 min left');

        await act(async () => {
            jest.advanceTimersByTime(scaleMs(60 * 1000));
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Focus · 9 min left');
    });

    it('re-sends the tray tooltip in the new language', async () => {
        const view = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + scaleMs(10 * 60 * 1000),
        });
        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('Focus · 10 min left');

        await act(async () => {
            setActiveLanguage('zh');
        });
        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, language: 'zh' },
        });

        expect(api.setTrayTooltip).toHaveBeenLastCalledWith('专注中 · 剩余 10 分钟');
    });

    it('clears a focusing board that was deleted on the kanban page', async () => {
        const view = await renderTimer();

        await rerenderTimer(view, {
            ...view.props,
            // A timer field has to change as well: shouldComponentUpdate ignores
            // a kanban-only update (see `uiStateNames`).
            timer: { ...view.props.timer, isRunning: true },
            kanban: { ...view.props.kanban, boards: {} },
        });

        expect(view.actions.setBoardId).toHaveBeenCalledWith(undefined);
    });

    it('clears a focusing board that was hidden on the kanban page', async () => {
        const view = await renderTimer();

        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, isRunning: true },
            kanban: { ...view.props.kanban, boards: { b1: { ...boards.b1, hidden: true } } },
        });

        expect(view.actions.setBoardId).toHaveBeenCalledWith(undefined);
    });

    it('renders the compact layout without the help and side bar controls', async () => {
        const compact = await renderTimer({ compact: true });

        expect(compact.queryByRole('button', { name: 'Help' })).toBeNull();
        expect(compact.container.querySelector('aside')).toBeNull();
        expect(compact.queryByRole('combobox')).toBeTruthy();

        cleanup();
        const normal = await renderTimer();
        expect(normal.getByRole('button', { name: 'Help' })).toBeTruthy();
        expect(normal.container.querySelector('aside')).not.toBeNull();
    });

    it('hides the side bar when the layout gets narrow', async () => {
        const { ref, container } = await renderTimer();
        const aside = container.querySelector('aside') as HTMLElement;
        expect(aside.style.marginLeft).toBe('0px');

        Object.defineProperty(ref.current!.selfRef.current!, 'clientWidth', {
            configurable: true,
            value: 500,
        });
        act(() => ref.current!.onResize());

        expect(container.querySelector('aside')!.style.marginLeft).toBe('-300px');
    });

    it('toggles the theme and turns off following the system theme', async () => {
        const { ref, actions } = await renderTimer({
            themeId: LIGHT_THEME_ID,
            followSystemTheme: true,
        });

        act(() => ref.current!.toggleTheme());

        expect(actions.setThemeId).toHaveBeenCalledWith(DARK_THEME_ID);
        expect(actions.setFollowSystemTheme).toHaveBeenCalledWith(false);
    });

    it('toggles from the palette actually shown when following a dark system', async () => {
        const originalMatchMedia = window.matchMedia;
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: jest.fn().mockReturnValue({ matches: true }),
        });
        try {
            const { ref, actions } = await renderTimer({
                themeId: LIGHT_THEME_ID,
                lightThemeId: CATPPUCCIN_LATTE_THEME_ID,
                darkThemeId: ROSE_PINE_MAIN_THEME_ID,
                followSystemTheme: true,
            });

            act(() => ref.current!.toggleTheme());

            expect(actions.setThemeId).toHaveBeenCalledWith(CATPPUCCIN_LATTE_THEME_ID);
            expect(actions.setFollowSystemTheme).toHaveBeenCalledWith(false);
        } finally {
            Object.defineProperty(window, 'matchMedia', {
                configurable: true,
                value: originalMatchMedia,
            });
        }
    });

    it('switches to the saved palette of the opposite base', async () => {
        const { ref, actions } = await renderTimer({
            themeId: ROSE_PINE_MAIN_THEME_ID,
            lightThemeId: CATPPUCCIN_LATTE_THEME_ID,
            darkThemeId: ROSE_PINE_MAIN_THEME_ID,
            followSystemTheme: false,
        });

        act(() => ref.current!.toggleTheme());

        expect(actions.setThemeId).toHaveBeenCalledWith(CATPPUCCIN_LATTE_THEME_ID);
    });

    it('renders the focusing board in the sider', async () => {
        const view = await renderTimer();

        // The board is a real connected subtree now: the list title comes
        // from the store fixtures, so a silent null or an empty store fails.
        expect(view.getByText('Todo')).toBeTruthy();
    });

    it('switches between the normal and mini window', async () => {
        const mini = await renderTimer({ minimize: true });

        expect(mini.getByText('Board One')).toBeTruthy();
        expect(mini.getByText('25')).toBeTruthy();

        fireEvent.click(mini.getByRole('button', { name: 'Expand (F12)' }));
        expect(mini.actions.setMinimize).toHaveBeenCalledWith(false);

        cleanup();
        const normal = await renderTimer();
        fireEvent.click(
            normal.container.querySelector('[aria-label="fullscreen-exit"]')!.closest('button')!
        );
        expect(normal.actions.setMinimize).toHaveBeenCalledWith(true);
    });

    it('shows the ending mask and the staged session count', async () => {
        const view = await renderTimer({ sessionEnding: true });

        const mask = view.getByRole('group', { name: 'Session ending' });
        // No session has been staged, so the headline counts today only.
        expect(within(mask).getByText('Today Pomodoros 0')).toBeTruthy();
    });

    // Regression: this boundary used to implement only `componentDidCatch`, so
    // React re-rendered the same failing child, the second throw escaped to
    // AppErrorBoundary, and unmounting Timer discarded the running session
    // (`monitor.discard()`). The fallback keeps the instance -- and with it the
    // monitor, the countdown interval and the tray entries -- alive.
    it('replaces the page with a retry fallback and keeps the instance alive', async () => {
        // React reports the caught error on the console; that output is the
        // subject of this test, so it is claimed here.
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        try {
            mockProgressThrows = true;
            const view = await renderTimer();
            expect(view.container.textContent).toContain('The timer page could not be drawn');

            const instance = view.ref.current;
            mockProgressThrows = false;
            fireEvent.click(view.getByRole('button', { name: 'Retry' }));

            expect(view.ref.current).toBe(instance);
            expect(view.container.textContent).toContain('25:00');
        } finally {
            mockProgressThrows = false;
            consoleError.mockRestore();
        }
    });

    it('stops the session when the tray stop entry is used', async () => {
        const { actions } = await renderTimer();
        const trayHandler = api.onTrayAction.mock.calls[0][0];

        await act(async () => {
            trayHandler('stop');
            await Promise.resolve();
        });

        expect(actions.stopTimer).toHaveBeenCalled();
        // Back to the app icon: the idle branch draws the bundled image.
        expect(trayIcons().some((src) => src.includes('image'))).toBe(true);
    });

    it('asks before stopping a focus session with progress', async () => {
        const { getByRole, actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });

        fireEvent.click(getByRole('button', { name: 'Stop' }));

        // The session must survive the click until the dialog is answered.
        expect(actions.stopTimer).not.toHaveBeenCalled();
        const dialog = dialogTitled('Stop this focus session?');
        expect(within(dialog).getByText(/Stopping discards the focus time/)).toBeTruthy();

        answerStopDialog('Stop', { dontRemind: true });

        expect(actions.stopTimer).toHaveBeenCalledTimes(1);
        expect(actions.setWarnBeforeStop).toHaveBeenCalledWith(false);
    });

    it('keeps the session when the stop confirmation is cancelled', async () => {
        const { getByRole, actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });

        fireEvent.click(getByRole('button', { name: 'Stop' }));
        answerStopDialog('Cancel', { dontRemind: true });

        expect(actions.stopTimer).not.toHaveBeenCalled();
        // The check box is honoured even when the session is kept.
        expect(actions.setWarnBeforeStop).toHaveBeenCalledWith(false);
    });

    it('stops immediately when the stop warning is switched off', async () => {
        const { getByRole, actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: false,
        });

        fireEvent.click(getByRole('button', { name: 'Stop' }));

        expect(screen.queryAllByRole('dialog')).toHaveLength(0);
        expect(actions.stopTimer).toHaveBeenCalledTimes(1);
    });

    it('asks before the tray stop entry discards a focus session', async () => {
        const { actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });
        const trayHandler = api.onTrayAction.mock.calls[0][0];

        await act(async () => {
            trayHandler('stop');
            await Promise.resolve();
        });

        // The discard is identical wherever the click came from.
        expect(
            within(dialogTitled('Stop this focus session?')).getByText(/Stopping discards/)
        ).toBeTruthy();
        expect(actions.stopTimer).not.toHaveBeenCalled();
    });

    it('asks before the mini strip stop entry discards a focus session', async () => {
        const { getByRole, actions } = await renderTimer({
            minimize: true,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });

        fireEvent.click(getByRole('button', { name: 'Stop' }));

        // The mini strip is where a stray click is easiest; the dialog asks
        // through the shared feedback layer, which restores the window.
        expect(
            within(dialogTitled('Stop this focus session?')).getByText(/Stopping discards/)
        ).toBeTruthy();
        expect(actions.stopTimer).not.toHaveBeenCalled();
    });

    it('stops a break without asking', async () => {
        const { getByRole, actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });

        fireEvent.click(getByRole('button', { name: 'Stop' }));

        // A break records nothing, so there is no progress to protect.
        expect(screen.queryAllByRole('dialog')).toHaveLength(0);
        expect(actions.stopTimer).toHaveBeenCalledTimes(1);
    });

    it('does not ask when there is no session to discard', async () => {
        const { getByRole, actions } = await renderTimer({ warnBeforeStop: true });

        fireEvent.click(getByRole('button', { name: 'Stop' }));

        expect(screen.queryAllByRole('dialog')).toHaveLength(0);
        expect(actions.stopTimer).toHaveBeenCalledTimes(1);
    });

    it('closes the stop confirmation when the session ends by itself', async () => {
        const view = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60_000,
            warnBeforeStop: true,
        });

        fireEvent.click(view.getByRole('button', { name: 'Stop' }));
        expect(
            within(dialogTitled('Stop this focus session?')).getByText(/Stopping discards/)
        ).toBeTruthy();

        // The clock can run out while the question is on screen; answering it
        // afterwards would discard the next session (automatic continuation).
        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, isRunning: false, sessionEnding: true },
        });

        expect(screen.queryAllByRole('dialog')).toHaveLength(0);
    });

    it('pauses or resumes from the tray and page hotkeys', async () => {
        const running = await renderTimer({ isRunning: true, targetTime: Date.now() + 60000 });
        const trayHandler = api.onTrayAction.mock.calls[0][0];

        act(() => trayHandler('pauseOrContinue'));
        expect(running.actions.pauseTimer).toHaveBeenCalled();

        act(() => running.ref.current!.onKeyDown('f6'));
        expect(running.actions.pauseTimer).toHaveBeenCalledTimes(2);

        cleanup();
        const idle = await renderTimer();
        await act(async () => {
            idle.ref.current!.onKeyDown('f5');
            await Promise.resolve();
        });

        expect(idle.actions.startTimer).toHaveBeenCalled();
        // The real monitor samples the active window as soon as it starts.
        expect(api.activeWin).toHaveBeenCalled();
    });

    it('refuses to switch modes while a session exists', async () => {
        const { ref, actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60000,
        });
        act(() => ref.current!.onKeyDown('shift+s'));

        expect(actions.switchFocusRestMode).not.toHaveBeenCalled();
        expect(
            await screen.findByText(
                'Cannot switch modes while a session exists — finish or stop it first.'
            )
        ).toBeTruthy();
    });

    it('extends a running session without dropping it', async () => {
        const { ref, actions } = await renderTimer({
            isRunning: true,
            targetTime: Date.now() + 60000,
        });

        await act(async () => {
            (ref.current as any).extendCurrentSession(10);
            await Promise.resolve();
        });

        // No monitor exists yet in this harness (the session was seeded through
        // props), so the extension starts one rather than dropping the session.
        expect(api.activeWin).toHaveBeenCalled();
        expect(actions.extendCurrentSession).toHaveBeenCalledWith(600);
        expect(actions.setSessionEnding).toHaveBeenCalledWith(false);
    });

    it('re-reads today sessions when the data reload token changes', async () => {
        const base = Date.now();
        const first = base + 60_000;
        const second = base + 120_000;
        await insertSession({ startTime: first });
        const view = await renderTimer();
        expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();

        // Import and "delete all" bump the token instead of restarting; the
        // page is permanently mounted, so this is the only signal it gets.
        await insertSession({ startTime: second });
        const next = {
            ...view.props,
            timer: { ...view.props.timer, sessionReloadToken: 1 },
        };
        await rerenderTimer(view, next);

        expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
        expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();
    });

    it('draws one dot per pomodoro of the day', async () => {
        const base = Date.now();
        const first = base + 60_000;
        const second = base + 120_000;
        await insertSession({ startTime: first });
        await insertSession({ startTime: second });

        const view = await renderTimer();

        // Each dot's accessible name is its session's start time; getByRole
        // also fails if a name matches more than one dot.
        expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
        expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();
    });

    it('reloads the day list when the first session after midnight starts', async () => {
        const base = Date.now();
        const first = base + 60_000;
        const second = base + 120_000;
        await insertSession({ startTime: first });
        await insertSession({ startTime: second });

        const view = await renderTimer();
        expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
        expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();

        // Cross midnight. The new day's range excludes yesterday's rows, so
        // the reload comes back empty and their dots must not survive it.
        jest.setSystemTime(new Date('2026-01-02T00:00:30Z'));

        await act(async () => {
            view.ref.current!.onStart();
        });

        expect(view.queryByRole('button', { name: dotName(first) })).toBeNull();
        expect(view.queryByRole('button', { name: dotName(second) })).toBeNull();
    });

    it('keeps the loaded day list when a session starts on the same day', async () => {
        const startTime = Date.now() + 60_000;
        await insertSession({ startTime });

        const view = await renderTimer();
        expect(view.getByRole('button', { name: dotName(startTime) })).toBeTruthy();
        const readsBefore = sessionFinds();

        await act(async () => {
            view.ref.current!.onStart();
        });

        // The same rows would come back anyway, so the dot alone cannot tell a
        // skipped query from a repeated one. The bridge is the only place
        // that can: no read was issued within the same day.
        expect(view.getByRole('button', { name: dotName(startTime) })).toBeTruthy();
        expect(sessionFinds()).toBe(readsBefore);
    });

    it('retries a failed day load when the clock returns to the cached day', async () => {
        // The rejected load is the point of this test; the page logs it.
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const runStart = Date.now();
            const first = runStart + 60_000;
            const second = runStart + 120_000;
            const third = runStart + 3600_000;
            await insertSession({ startTime: first });
            await insertSession({ startTime: second });

            const view = await renderTimer();
            expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
            expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();

            // Cross midnight; this reload fails, so the list stays yesterday's.
            jest.setSystemTime(new Date('2026-01-02T00:00:30Z'));
            failNextSessionFind = true;
            await act(async () => {
                view.ref.current!.onStart();
            });
            expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
            expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();

            // Back to the day the cached list came from. A failed load must
            // not mark that day as loaded, or this start skips the retry and
            // keeps showing yesterday's dots.
            jest.setSystemTime(new Date(runStart + 3600_000));
            await insertSession({ startTime: third });
            await act(async () => {
                view.ref.current!.onStart();
            });

            expect(view.getByRole('button', { name: dotName(first) })).toBeTruthy();
            expect(view.getByRole('button', { name: dotName(second) })).toBeTruthy();
            expect(view.getByRole('button', { name: dotName(third) })).toBeTruthy();
        } finally {
            consoleError.mockRestore();
        }
    });

    it("shows the mode and today's count under the countdown", async () => {
        await insertSession({ startTime: Date.now() + 1000 });
        await insertSession({ startTime: Date.now() + 2000 });
        await insertSession({ startTime: Date.now() + 3000 });

        const view = await renderTimer();

        // The tomato is an SVG, so the line reads as mode + separator + count.
        view.getByText(`${t('timer.stats.focusing')} · 3`);
    });

    it('shows today sessions and opens the more panel', async () => {
        await insertSession({ startTime: Date.now() + 1000 });
        await insertSession({ startTime: Date.now() + 2000 });
        const view = await renderTimer();

        expectStatsPanel(view, false);

        await openStatsPanel(view);

        expect(view.getByText('Time Spent')).toBeTruthy();
        expectStatsPanel(view, true);
    });

    it('closes the open stats panel when switching to compact mode', async () => {
        await insertSession();
        const view = await renderTimer();

        await openStatsPanel(view);
        expectStatsPanel(view, true);

        const compactProps = {
            ...view.props,
            timer: { ...view.props.timer, compact: true },
        };
        await rerenderTimer(view, compactProps);
        // The charts cannot fit the compact window, so the panel closes
        // instead of staying open-but-clipped.
        expectStatsPanel(view, false);

        // Expanding back leaves the panel closed: the button toggles on from
        // a clean state instead of opening a panel that was never visible.
        const expandedProps = {
            ...compactProps,
            timer: { ...compactProps.timer, compact: false },
        };
        await rerenderTimer(view, expandedProps);
        expectStatsPanel(view, false);
    });

    it('closes the open stats panel when the window becomes the mini strip', async () => {
        await insertSession();
        const view = await renderTimer();

        await openStatsPanel(view);
        expectStatsPanel(view, true);

        const miniProps = {
            ...view.props,
            timer: { ...view.props.timer, minimize: true },
        };
        await rerenderTimer(view, miniProps);
        // The strip does not render the panel at all, so it must not come back
        // open when the window expands again.
        expectStatsPanel(view, false);

        const expandedProps = {
            ...miniProps,
            timer: { ...miniProps.timer, minimize: false },
        };
        await rerenderTimer(view, expandedProps);
        expectStatsPanel(view, false);
    });

    it('closes the open stats panel when the window goes to the tray', async () => {
        await insertSession();
        const view = await renderTimer();

        await openStatsPanel(view);
        expectStatsPanel(view, true);

        const trayProps = {
            ...view.props,
            timer: { ...view.props.timer, inTray: true },
        };
        await rerenderTimer(view, trayProps);
        // Nobody is looking: the treemap and the word cloud are released now,
        // not after the page-unload grace -- the Timer page never unmounts.
        expectStatsPanel(view, false);

        const backProps = {
            ...trayProps,
            timer: { ...trayProps.timer, inTray: false },
        };
        await rerenderTimer(view, backProps);
        expectStatsPanel(view, false);
    });

    it('closes the open stats panel before the window is handed over', async () => {
        // Regression: the close path announces the hide before asking the main
        // process, so the panel is gone from the frame that Windows shows again
        // on restore. The tray event arrives too late for that frame and the
        // charts flashed back for a moment.
        await insertSession();
        const view = await renderTimer();

        await openStatsPanel(view);
        expectStatsPanel(view, true);

        act(() => announceWindowHideIntent());

        expectStatsPanel(view, false);
    });

    it('expands the window and opens the stats panel when clicked in compact mode', async () => {
        await insertSession();
        const view = await renderTimer({ compact: true });

        await openStatsPanel(view);

        expect(view.actions.setCompact).toHaveBeenCalledWith(false);
        expectStatsPanel(view, true);
    });

    it('marks the mini window as confirming while the ending mask is up', async () => {
        const view = await renderTimer({ minimize: true });

        expect(view.queryByRole('button', { name: 'Start Next Session' })).toBeNull();

        cleanup();
        const confirming = await renderTimer({ minimize: true, sessionEnding: true });
        // Confirming replaces the transport controls with the two answers to
        // "is this session done?".
        expect(confirming.getByRole('button', { name: 'Start Next Session' })).toBeTruthy();
        expect(confirming.getByRole('button', { name: 'Finish' })).toBeTruthy();
    });

    // Regression: the strip's confirm buttons bound `onClick` straight to
    // `onMaskClick`, so React's click event arrived as the picked card id. The
    // session then failed IPC validation and was never saved (b2f8c0d).
    it('saves the finished pomodoro when the mini strip confirms it', async () => {
        const { getByRole, actions } = await stageFinishedFocusSessionInMini();

        await confirmFromMiniStrip(getByRole('button', { name: 'Finish' }));

        const [record, cardId] = actions.timerFinished.mock.calls[0] ?? [];
        // The record comes from the real sampler: an id it generated, the
        // window it observed, and the nominal length the page writes. The
        // failure has to name the culprit: an event object would print as
        // `object` here, where `no card` is the expected value.
        expect({
            saved: typeof record?._id === 'string' && record._id.length > 0,
            app: Object.keys(record?.apps ?? {}).join(','),
            spent: record?.spentTimeInHour,
            cardId: cardId === undefined ? 'no card' : typeof cardId,
        }).toEqual({
            saved: true,
            app: 'editor',
            spent: baseTimer.focusDuration / 3600,
            cardId: 'no card',
        });
    });

    it('credits no card id when the mini strip starts the next session', async () => {
        const { getByRole, actions } = await stageFinishedFocusSessionInMini();

        await confirmFromMiniStrip(getByRole('button', { name: 'Start Next Session' }));

        const [record, cardId] = actions.timerFinished.mock.calls[0] ?? [];
        expect({
            saved: typeof record?._id === 'string' && record._id.length > 0,
            cardId: cardId === undefined ? 'no card' : typeof cardId,
        }).toEqual({ saved: true, cardId: 'no card' });
    });

    // Regression: the saved record read the live `focusDuration`, so raising
    // the focus setting while a session ran made it save the new length.
    it('records the duration a session started with after the focus setting changes', async () => {
        const view = await renderTimer({ minimize: true, sessionDuration: 25 * 60 });
        await act(async () => {
            view.ref.current!.onStart();
            jest.advanceTimersByTime(1000);
            await Promise.resolve();
        });

        const raised = {
            ...view.props,
            timer: {
                ...view.props.timer,
                isRunning: true,
                focusDuration: 40 * 60,
                sessionDuration: 25 * 60,
                targetTime: justExpired(),
            },
        };
        await rerenderTimer(view, raised);
        await act(async () => {
            jest.advanceTimersByTime(1000);
            await Promise.resolve();
        });
        expect(view.actions.setSessionEnding).toHaveBeenCalledWith(true);

        await rerenderTimer(view, {
            ...raised,
            timer: { ...raised.timer, sessionEnding: true },
        });
        await confirmFromMiniStrip(view.getByRole('button', { name: 'Finish' }));

        const [record] = view.actions.timerFinished.mock.calls[0] ?? [];
        expect(record?.spentTimeInHour).toBe((25 * 60) / 3600);
    });

    it('resumes a paused session instead of starting a new one', async () => {
        const { ref, actions } = await renderTimer({
            isRunning: false,
            targetTime: Date.now() + 5000,
        });

        await act(async () => {
            ref.current!.onPauseResumeOrStart();
            await Promise.resolve();
        });

        expect(actions.continueTimer).toHaveBeenCalled();
        expect(actions.startTimer).not.toHaveBeenCalled();
        // The paused session had no monitor yet, so resuming starts the real
        // sampler.
        expect(api.activeWin).toHaveBeenCalled();
    });

    it('switches modes only when no session is alive', async () => {
        const { ref, actions } = await renderTimer();

        await act(async () => {
            ref.current!.switchMode();
            await Promise.resolve();
        });

        expect(actions.switchFocusRestMode).toHaveBeenCalled();
        expect(trayIcons().some((src) => src.includes('image'))).toBe(true);
    });

    it('finishes a break without asking for a confirmation', async () => {
        const { ref, actions } = await renderTimer({ isFocusing: false, isRunning: true });

        await act(async () => {
            await (ref.current as any).onFinishButtonClick();
            await Promise.resolve();
        });

        expect(actions.setSessionEnding).toHaveBeenCalledWith(true);
        expect(actions.pauseTimer).toHaveBeenCalled();
        expect(actions.changeAppTab).toHaveBeenCalledWith('timer');
        expect(api.notify).not.toHaveBeenCalled();
        // The confirming disc for a break carries the grapes, so the main
        // process can tell "waiting for confirmation" from a running icon.
        expect(trayIcons().some((src) => src.includes('🍇'))).toBe(true);
    });

    // Regression: finishing a session used to switch to the Timer page
    // unconditionally, dropping the user out of an open board editor and
    // leaving a drag half-finished. The mask is app-level now, so staying put
    // is safe.
    it('stays on the current page when the return-to-timer setting is off', async () => {
        const { ref, actions } = await renderTimer({
            returnToTimerOnSessionEnd: false,
            isFocusing: false,
            isRunning: true,
        });

        await act(async () => {
            await (ref.current as any).onFinishButtonClick();
        });

        expect(actions.setSessionEnding).toHaveBeenCalledWith(true);
        expect(actions.pauseTimer).toHaveBeenCalled();
        expect(actions.changeAppTab).not.toHaveBeenCalled();
    });

    it('refuses to finish a focus session below the configured minimum', async () => {
        const { ref, actions } = await renderTimer({
            minFinishDuration: 600,
            isRunning: true,
            // A freshly started session: the whole focus duration is still
            // ahead, so nothing has been focused yet at any clock scale.
            targetTime: Date.now() + scaleMs(baseTimer.focusDuration * 1000),
        });
        await act(async () => {
            await (ref.current as any).onFinishButtonClick();
        });

        expect(actions.setSessionEnding).not.toHaveBeenCalled();
        expect(await screen.findByText('Focus at least for 10 minutes to finish')).toBeTruthy();
    });

    it('completes a break through the countdown and notifies the user', async () => {
        const { actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: justExpired(),
        });

        await act(async () => {
            // One tick is enough: the session had already expired when the page
            // mounted, so `countdownSeconds` comes back negative and the page
            // ends it on the first tick.
            jest.advanceTimersByTime(1000);
        });

        expect(api.notify).toHaveBeenCalled();
        expect(actions.setSessionEnding).toHaveBeenCalledWith(true);
        expect(api.focusOnWindow).toHaveBeenCalled();
    });

    it('leaves a window in the tray where it is when the session ends', async () => {
        const { actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: justExpired(),
            inTray: true,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        // The confirming disc and the system notification are the only
        // channels a tray window has; bringing the window back would interrupt
        // the app the user switched to.
        expect(api.notify).toHaveBeenCalled();
        expect(actions.setSessionEnding).toHaveBeenCalledWith(true);
        expect(api.focusOnWindow).not.toHaveBeenCalled();
    });

    it('opens the window after a session in the tray when the setting is on', async () => {
        await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: justExpired(),
            inTray: true,
            openWindowOnSessionEnd: true,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        // Same as the tray's Open entry: the window comes back in the shape it
        // was closed with, so the main process has to be told the reveal is
        // intended (`true`), not left to its tray guard.
        expect(api.focusOnWindow).toHaveBeenCalledWith(true);
    });

    // The automatic-continuation cases below run on real timers: the flow
    // spans several act scopes (flush -> save -> next macrotask), and advancing
    // fake timers inside them makes React warn about an un-awaited
    // `act(async)`. What the user observes -- the next session starting -- is
    // awaited with `waitFor` instead of the clock.
    it('starts the next focus session by itself when a break ends', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            // Still running: `onDone` is called directly, and a target in the
            // past would let the countdown tick end the *next* session too (the
            // dispatches are mocked, so the props keep describing this one).
            targetTime: Date.now() + 60_000,
            autoStartWork: true,
        });

        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        // No ending mask in any window mode: the break is confirmed by the
        // page itself and the next session starts without a click.
        expect(actions.setSessionEnding).not.toHaveBeenCalledWith(true);
        expect(actions.timerFinished).toHaveBeenCalled();
        expect(actions.startTimer).toHaveBeenCalled();
    });

    it('plays the reminder once when the automatic continuation takes over', async () => {
        jest.useRealTimers();
        const { ref } = await renderTimer({
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            autoStartWork: true,
            shortBreakSoundPath: 'C:\\sounds\\short.wav',
            soundVolume: 0.3,
        });

        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(played).toHaveLength(1));

        // The ended session is still announced even though its mask never
        // appears; the second chime (a minute later) is not scheduled because
        // the next session is already running.
        expect(played[0].src).toBe(soundUrl('C:\\sounds\\short.wav'));
        expect(played[0].volume).toBe(0.3);
    });

    it('confirms the finished focus session and starts the next break by itself', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer(
            { autoStartBreak: true },
            {
                lists: { l1: { _id: 'l1', title: 'Doing', cards: ['c1'] } },
                cards: {
                    c1: {
                        _id: 'c1',
                        title: 'Card',
                        content: '',
                        sessionIds: [],
                        spentTimeInHour: { estimated: 0, actual: 0 },
                    },
                },
            }
        );

        await act(async () => {
            ref.current!.onStart();
            // The sampler takes its first sample on start; let that land so
            // the record is built from the observed window.
            await Promise.resolve();
        });
        actions.startTimer.mockClear();

        await act(async () => {
            await (ref.current as any).onFinishButtonClick();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        expect(actions.setSessionEnding).not.toHaveBeenCalledWith(true);
        // The record still reaches the save path before the break starts, and
        // without a card pick it falls back to the board's first card.
        expect(actions.timerFinished).toHaveBeenCalledWith(
            expect.objectContaining({
                spentTimeInHour: baseTimer.focusDuration / 3600,
                apps: expect.objectContaining({ editor: expect.anything() }),
            }),
            'c1'
        );
        expect(actions.startTimer).toHaveBeenCalled();
    });

    it('continues by itself while the window is in the tray', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            inTray: true,
            autoStartWork: true,
        });

        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        expect(actions.setSessionEnding).not.toHaveBeenCalledWith(true);
        expect(actions.startTimer).toHaveBeenCalled();
        // A tray window stays where it is, exactly as it does without the
        // automatic start (the setting is off).
        expect(api.focusOnWindow).not.toHaveBeenCalled();
    });

    it('leaves a normal window where it is when the next session starts itself', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            autoStartWork: true,
        });

        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        // Nothing waits for a click, so pulling the window forward would only
        // steal focus from the app the user moved on to -- and flash the
        // taskbar button -- once per session.
        expect(api.focusOnWindow).not.toHaveBeenCalled();
    });

    it('opens the window after an automatic start when the setting is on', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            inTray: true,
            openWindowOnSessionEnd: true,
            autoStartWork: true,
        });

        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        // The opt-in setting still wins: `true` is what tells the main process
        // the tray reveal is intended.
        expect(api.focusOnWindow).toHaveBeenCalledWith(true);
    });

    it('skips the no-board warning for the automatic start', async () => {
        jest.useRealTimers();
        const { ref, actions } = await renderTimer({
            boardId: undefined,
            warnBeforeFocusStart: true,
            isFocusing: false,
            isRunning: true,
            targetTime: Date.now() + 60_000,
            autoStartWork: true,
        });
        await act(async () => {
            await (ref.current as any).onDone();
        });
        await waitFor(() => expect(actions.startTimer).toHaveBeenCalled());

        // Nobody may be in front of the window (mini / tray), so the warning
        // would hold up the session the switch promised to start.
        expect(screen.queryAllByRole('dialog')).toHaveLength(0);
        expect(actions.startTimer).toHaveBeenCalled();
    });

    it('tells the main process a finished session is waiting for confirmation', async () => {
        const view = await renderTimer({ sessionEnding: false });
        api.setUnconfirmedSession.mockClear();

        await rerenderTimer(view, {
            ...view.props,
            timer: { ...view.props.timer, sessionEnding: true },
        });

        // The staged record only reaches SQLite on confirmation; the quit guard
        // needs to know it is still in memory.
        expect(api.setUnconfirmedSession).toHaveBeenCalledWith(true);
    });

    it('clears the quit guard when the page unmounts', async () => {
        const view = await renderTimer({ sessionEnding: true });
        api.setUnconfirmedSession.mockClear();

        await act(async () => {
            view.unmount();
        });

        // A boundary that replaced this page has nothing left to confirm, and a
        // crash page must still be able to quit.
        expect(api.setUnconfirmedSession).toHaveBeenCalledWith(false);
    });

    it('turns a mini strip into the normal layout when a quit is refused', async () => {
        const { actions } = await renderTimer({ minimize: true });

        act(() => {
            quitBlockedListener?.();
        });

        expect(actions.setMinimize).toHaveBeenCalledWith(false);
    });

    it('turns a compact window into the normal layout when a quit is refused', async () => {
        const { actions } = await renderTimer({ compact: true });

        act(() => {
            quitBlockedListener?.();
        });

        expect(actions.setCompact).toHaveBeenCalledWith(false);
    });

    it('plays the short break sound at the configured volume when a break ends', async () => {
        await renderTimer({
            // The store raises the ending flag when the session finishes; the
            // reminder callback reads it before playing.
            sessionEnding: true,
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: justExpired(),
            shortBreakSoundPath: 'C:\\sounds\\short.wav',
            soundVolume: 0.3,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(played).toHaveLength(1);
        expect(played[0].src).toBe(soundUrl('C:\\sounds\\short.wav'));
        expect(played[0].volume).toBe(0.3);
    });

    it('plays the long break sound when the fourth break ends', async () => {
        await renderTimer({
            sessionEnding: true,
            isFocusing: false,
            iBreak: 0,
            isRunning: true,
            targetTime: justExpired(),
            longBreakSoundPath: 'C:\\sounds\\long.wav',
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(played.map((audio) => audio.src)).toEqual([soundUrl('C:\\sounds\\long.wav')]);
    });

    it('stays silent when the row is switched off', async () => {
        await renderTimer({
            sessionEnding: true,
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: justExpired(),
            shortBreakSoundPath: 'C:\\sounds\\short.wav',
            shortBreakSoundEnabled: false,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(played).toHaveLength(0);
    });

    it('stays silent at zero volume', async () => {
        await renderTimer({
            sessionEnding: true,
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: justExpired(),
            soundVolume: 0,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(played).toHaveLength(0);
    });

    it('ends a finished session only once, even if another tick arrives first', async () => {
        // The store flips `isRunning` a render after `onDone` dispatches it; a
        // tick in between must not end the same target again (that would stage
        // the record and play the reminder twice).
        await renderTimer({
            sessionEnding: true,
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: justExpired(),
        });

        await act(async () => {
            // Covers the second and third ticks at both clock scales.
            jest.advanceTimersByTime(Math.max(scaleMs(5000), 1500));
        });

        expect(played).toHaveLength(1);
    });

    it('falls back to the bundled chime when the file cannot be played', async () => {
        playbackFails = true;
        // The fallback fails in this test as well; the page logs that on an
        // expected error path, which the console gate would otherwise fail.
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        const view = await renderTimer({
            sessionEnding: true,
            isFocusing: false,
            iBreak: 1,
            isRunning: true,
            targetTime: justExpired(),
            shortBreakSoundPath: 'C:\\sounds\\short.wav',
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
            await Promise.resolve();
        });

        expect(played.map((audio) => audio.src)).toEqual([
            soundUrl('C:\\sounds\\short.wav'),
            DEFAULT_SOUND_URL,
        ]);
        expect(
            await view.findByText('Cannot play short.wav; the default chime is used instead.')
        ).toBeTruthy();

        errorSpy.mockRestore();
    });

    it('skips the desktop notification when the switch is off', async () => {
        await renderTimer({
            isFocusing: false,
            isRunning: true,
            targetTime: justExpired(),
            desktopNotification: false,
        });

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(api.notify).not.toHaveBeenCalled();
    });

    it('asks before starting a focus session without a board', async () => {
        const { ref, actions } = await renderTimer({
            boardId: undefined,
            warnBeforeFocusStart: true,
        });
        act(() => ref.current!.onKeyDown('f5'));

        const dialog = dialogTitled('No board selected');
        expect(within(dialog).getByText(/The session cannot be linked to any board/)).toBeTruthy();
        expect(actions.startTimer).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByRole('checkbox', { name: "Don't remind me again" }));
        fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));

        expect(actions.startTimer).toHaveBeenCalled();
        expect(actions.setWarnBeforeFocusStart).toHaveBeenCalledWith(false);
    });

    it('shows the focused board icon without styling the sider heading', async () => {
        const markedBoards = {
            b1: {
                ...boards.b1,
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'tint',
            },
        };
        await renderTimer({ boardId: 'b1', isFocusing: true }, { boards: markedBoards });
        const sider = screen.getByRole('complementary');
        const heading = within(sider).getByRole('heading', { name: 'Board One' });
        const icon = within(heading).getByRole('img', { name: 'read', hidden: true });
        const shown = getComputedStyle(icon).color;

        expect(contrastRatio(shown, lightTokens.bgSunken)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.bgSunken)).toBeLessThanOrEqual(7);
        expect(heading.style.backgroundColor).toBe('');
        expect(heading.style.boxShadow).toBe('');
    });
});
