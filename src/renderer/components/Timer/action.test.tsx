import {
    actions,
    defaultState,
    extendCurrentSession,
    reducer,
    setFocusDuration,
    setLongBreakDuration,
    setMinFinishDuration,
    setRestDuration,
    setSessionEnding,
    pauseTimer,
    setWarnBeforeFocusStart,
    setWarnBeforeStop,
    resetSettingsToDefaults,
    startTimer,
    timerFinished,
    stopTimer,
    TimerState,
} from './action';
import { getFocusStartWarning, getFocusStartWarningIfEnabled } from './focusStartWarning';
import { LABEL_COLORS, LABEL_COLOR_SLOTS } from '../Kanban/Card/labelPalette';
import { t } from '../../i18n';
import { generateRandomName } from '../../utils';
import { getAllSession } from '../../monitor/sessionManager';
import { DEBUG_TIME_SCALE, scaleMs, timeScale } from '../../../config';
import { PomodoroRecord } from '../../monitor/type';
import dbs from '../../dbs';
import { feedback } from '../feedback';
import { Dispatch } from 'redux';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('../feedback', () => ({
    feedback: {
        toast: jest.fn(),
        alert: jest.fn(),
        confirm: jest.fn(),
        notice: jest.fn(),
        closeNotice: jest.fn(),
    },
}));

/** A test that switches to fake timers must not leak them into the next one. */
afterEach(() => {
    jest.useRealTimers();
});

/**
 * The preload methods that mirror a setting into the main process. The test
 * bridge only carries the database, so a caller has to supply these; the saved
 * values are put back so later tests see the bridge they expect.
 */
function stubMainProcessSettingsApi() {
    const api = window.api as any;
    const saved = {
        setLogLevel: api.setLogLevel,
        openAtLogin: api.openAtLogin,
        compactWindow: api.compactWindow,
    };
    const calls = {
        setLogLevel: jest.fn(),
        openAtLogin: jest.fn(),
        compactWindow: jest.fn(),
    };
    Object.assign(api, calls);

    return {
        calls,
        restore: () => {
            for (const [key, value] of Object.entries(saved)) {
                if (value === undefined) {
                    delete api[key];
                } else {
                    api[key] = value;
                }
            }
        },
    };
}

describe('Reducer', () => {
    it('starts from the default timer state', () => {
        const state = reducer(undefined, pauseTimer());
        expect(state).toHaveProperty('targetTime');
        expect(state).toHaveProperty('focusDuration');
        expect(state).toHaveProperty('restDuration');
        expect(state).toHaveProperty('isRunning');
        expect(state).toHaveProperty('isFocusing');
        expect(state.sessionEnding).toBe(false);
    });

    it('raises and lowers the ending mask, so the pages can react to it', () => {
        let state = reducer(undefined, setSessionEnding(true));
        expect(state.sessionEnding).toBe(true);
        state = reducer(state, setSessionEnding(false));
        expect(state.sessionEnding).toBe(false);
    });

    it('applies start and stop to the clock', () => {
        let state = reducer(undefined, startTimer());
        expect(state.isRunning).toBeTruthy();
        state = reducer(state, pauseTimer());
        expect(state.isRunning).toBeFalsy();
        state = reducer(state, startTimer());
        expect(state.isRunning).toBeTruthy();
    });

    it('runs both clock writes on the configured scale outside production', () => {
        // Jest runs with NODE_ENV=test, so the debug clock answers exactly like
        // in development: `timeScale()` must hand `DEBUG_TIME_SCALE` through
        // outside production. The constant itself is a debugging knob the
        // developer may turn at any time (120 by default, lowered to watch a
        // whole session in wall time), so this asserts the GATE, not a hard
        // coded value -- the old `toBeGreaterThan(1)` broke every dev who set
        // the scale to 1. What still pins the behaviour down is that both
        // writes -- starting a session and extending one on the ending mask --
        // go through the SAME scale: the `scaleMs` expectations below hold for
        // any value of it (was: a hard coded 1s in `Timer.extendCurrentSession`
        // with the reducer not scaling at all).
        expect(timeScale()).toBe(DEBUG_TIME_SCALE);

        const startBefore = new Date().getTime();
        let state = reducer(undefined, startTimer());
        const startAfter = new Date().getTime();
        const startNominal = scaleMs(defaultState.focusDuration * 1000);
        const startSpan = state.targetTime! - startBefore;
        expect(startSpan).toBeGreaterThanOrEqual(startNominal);
        expect(startSpan).toBeLessThanOrEqual(startNominal + (startAfter - startBefore));

        const extBefore = new Date().getTime();
        state = reducer(state, extendCurrentSession(5 * 60));
        const extAfter = new Date().getTime();
        const extNominal = scaleMs(5 * 60 * 1000);
        const extSpan = state.targetTime! - extBefore;
        expect(extSpan).toBeGreaterThanOrEqual(extNominal);
        expect(extSpan).toBeLessThanOrEqual(extNominal + (extAfter - extBefore));
        // An extension resumes the focusing session behind the ending mask.
        expect(state.isFocusing).toBe(true);
        expect(state.isRunning).toBe(true);
    });

    it('leaves the clock at nominal length in production', () => {
        const originalEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        try {
            const before = new Date().getTime();
            const state = reducer(undefined, startTimer());
            const after = new Date().getTime();
            const nominal = defaultState.focusDuration * 1000;
            const span = state.targetTime! - before;
            expect(span).toBeGreaterThanOrEqual(nominal);
            expect(span).toBeLessThanOrEqual(nominal + (after - before));
        } finally {
            process.env.NODE_ENV = originalEnv;
        }
    });

    it('applies focus and rest duration settings', () => {
        let state = reducer(undefined, setFocusDuration(100));
        expect(state.focusDuration).toBe(100);
        state = reducer(state, setRestDuration(123));
        expect(state.restDuration).toBe(123);
    });

    // Regression: the saved record and progress read the live setting, so
    // changing focus duration mid-session rewrote the session that had
    // already started with another length.
    it('keeps a running session on the duration it started with', () => {
        let state = reducer({ ...defaultState, focusDuration: 25 * 60 }, startTimer());
        expect(state.sessionDuration).toBe(25 * 60);

        state = reducer(state, setFocusDuration(40 * 60));
        expect({
            live: state.focusDuration,
            session: state.sessionDuration,
        }).toEqual({ live: 40 * 60, session: 25 * 60 });

        state = reducer(state, stopTimer());
        expect(reducer(state, startTimer()).sessionDuration).toBe(40 * 60);
    });

    it('guards the Finish button with a configurable minimum of 25 minutes', () => {
        const state = reducer(undefined, pauseTimer());
        // As long as the default focus session: finishing a full one is always
        // allowed, finishing early never is -- until the setting says otherwise.
        expect(state.minFinishDuration).toBe(25 * 60);
        expect(reducer(state, setMinFinishDuration(5 * 60)).minFinishDuration).toBe(5 * 60);
        // 0 is the settings page's "finish at any time" option.
        expect(reducer(state, setMinFinishDuration(0)).minFinishDuration).toBe(0);
    });

    it('puts every persisted setting back to its factory value', () => {
        const state = reducer(
            {
                ...defaultState,
                focusDuration: 40 * 60,
                themeId: 'dark',
                followSystemTheme: false,
                workSoundPath: 'C:\\sounds\\rain.mp3',
                contentOpacity: 0.4,
            },
            resetSettingsToDefaults()
        );

        expect({
            focusDuration: state.focusDuration,
            themeId: state.themeId,
            followSystemTheme: state.followSystemTheme,
            workSoundPath: state.workSoundPath,
            contentOpacity: state.contentOpacity,
        }).toEqual({
            focusDuration: 25 * 60,
            themeId: 'light',
            followSystemTheme: true,
            workSoundPath: undefined,
            contentOpacity: 1,
        });
    });

    // Regression: settings written before the light/dark rename store `day` /
    // `night`; `fetchSettings` has to normalize them so the theme toggle and
    // the ending mask see the current theme id.
    it.each([
        ['day', 'light'],
        ['night', 'dark'],
    ])(
        'normalizes the stored %s theme id to %s when reading settings',
        async (stored, expected) => {
            const previous = await dbs.settingDB.findOne({ name: 'setting' });
            try {
                await dbs.settingDB.update(
                    { name: 'setting' },
                    { $set: { themeId: stored } },
                    { upsert: true }
                );

                let state: TimerState = { ...defaultState };
                const dispatch = ((action: any) => {
                    state = reducer(state, action);
                }) as unknown as Dispatch;
                await actions.fetchSettings()(dispatch);

                expect({ stored, themeId: state.themeId }).toEqual({ stored, themeId: expected });
            } finally {
                if (previous === null) {
                    await dbs.settingDB.remove({ name: 'setting' });
                } else if (previous.themeId === undefined) {
                    await dbs.settingDB.update({ name: 'setting' }, { $unset: { themeId: true } });
                } else {
                    await dbs.settingDB.update(
                        { name: 'setting' },
                        { $set: { themeId: previous.themeId } }
                    );
                }
            }
        }
    );

    // A reset changes preferences, not what the user is doing: stopping their
    // session or bouncing them to another page would lose work.
    it('leaves the running session and the current page alone', () => {
        const running = reducer({ ...defaultState, currentTab: 'kanban' }, startTimer());
        const state = reducer(running, resetSettingsToDefaults());

        expect({ isRunning: state.isRunning, currentTab: state.currentTab }).toEqual({
            isRunning: true,
            currentTab: 'kanban',
        });
    });

    it('reminds before a focus session by default and can be turned off', () => {
        const state = reducer(undefined, pauseTimer());
        expect(state.warnBeforeFocusStart).toBe(true);
        expect(reducer(state, setWarnBeforeFocusStart(false)).warnBeforeFocusStart).toBe(false);
        expect(reducer(state, setWarnBeforeFocusStart(true)).warnBeforeFocusStart).toBe(true);
    });

    it('reminds before stopping a focus session by default and can be turned off', () => {
        const state = reducer(undefined, pauseTimer());
        expect(state.warnBeforeStop).toBe(true);
        expect(reducer(state, setWarnBeforeStop(false)).warnBeforeStop).toBe(false);
    });

    it('persists the stop reminder switch and reads it back after a restart', async () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        await actions.setWarnBeforeStop(false)(dispatch);

        expect(state.warnBeforeStop).toBe(false);
        expect((await dbs.settingDB.findOne({ name: 'setting' }))?.warnBeforeStop).toBe(false);

        let reloaded: TimerState = { ...defaultState };
        const reloadDispatch = ((action: any) => {
            reloaded = reducer(reloaded, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(reloadDispatch);

        expect(reloaded.warnBeforeStop).toBe(false);
    });

    it('records break count', async () => {
        let state: TimerState = reducer(undefined, setLongBreakDuration(100));
        expect(state.longBreakDuration).toBe(100);
        state = reducer(state, timerFinished());
        expect(state.iBreak).toBe(1);
        state = reducer(state, timerFinished());
        expect(state.iBreak).toBe(1);
        state = reducer(state, timerFinished());
        expect(state.iBreak).toBe(2);
        state = reducer(state, timerFinished());
        state = reducer(state, timerFinished());
        expect(state.iBreak).toBe(3);
    });

    it('applies navigation and setting actions to the timer state', async () => {
        // The four duration setters persist on a debounce. Keep the clock real
        // (the timer maths reads it) but let the test drive that one timer.
        jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask'] });
        let state: TimerState = Object.assign(defaultState, {});
        // @ts-ignore
        const dispatch: Dispatch = (action: any) => {
            state = reducer(state, action);
        };

        await actions.switchToKanban('n_id')(dispatch);
        expect(state.currentTab).toBe('kanban');
        await dispatch(actions.setBoardId('nn_i'));
        expect(state.boardId).toBe('nn_i');
        await actions.setScreenShotInterval(10)(dispatch);
        expect(state.screenShotInterval).toBe(10);
        await actions.setMonitorInterval(999)(dispatch);
        expect(state.monitorInterval).toBe(999);
        await actions.setStartOnBoot(false)(dispatch);
        expect(state.startOnBoot).toBeFalsy();
        await actions.setStartOnBoot(true)(dispatch);
        expect(state.startOnBoot).toBeTruthy();
        await actions.setFocusDuration(9018)(dispatch);
        expect(state.focusDuration).toBe(9018);
        await actions.setRestDuration(9991)(dispatch);
        expect(state.restDuration).toBe(9991);
        await actions.setLongBreakDuration(99991)(dispatch);
        expect(state.longBreakDuration).toBe(99991);
        await actions.setMinFinishDuration(4321)(dispatch);
        expect(state.minFinishDuration).toBe(4321);
        await actions.setScreenShotInterval(91111)(dispatch);
        expect(state.screenShotInterval).toBe(91111);
        await actions.setWarnBeforeFocusStart(false)(dispatch);
        expect(state.warnBeforeFocusStart).toBeFalsy();
        await actions.setWarnBeforeStop(false)(dispatch);
        expect(state.warnBeforeStop).toBeFalsy();
        await actions.setReturnToTimerOnSessionEnd(false)(dispatch);
        expect(state.returnToTimerOnSessionEnd).toBeFalsy();
        await dispatch(actions.startTimer());
        expect(state.targetTime).not.toBeUndefined();
        expect(state.isRunning).toBeTruthy();
        const leftTime = state.targetTime! - new Date().getTime();
        await dispatch(actions.pauseTimer());
        expect(state.isRunning).toBeFalsy();
        // `continueTimer` restarts from the remainder captured at pause time,
        // so proving it needs no wall-clock wait.
        const targetTime = new Date().getTime() + leftTime;
        await dispatch(actions.continueTimer());
        expect(state.isRunning).toBeTruthy();
        expect(state.targetTime! / 1000).toBeCloseTo(targetTime / 1000, 1);
        await dispatch(actions.stopTimer());
        expect(state.targetTime).toBeUndefined();
        expect(state.isRunning).toBeFalsy();

        const oldState = Object.assign(state, {});
        state = defaultState;
        // Let the debounced settings writes land before reading them back.
        await jest.advanceTimersByTimeAsync(400);
        await actions.fetchSettings()(dispatch);
        const settings = [
            'focusDuration',
            'restDuration',
            'monitorInterval',
            'screenShotInterval',
            'startOnBoot',
            'longBreakDuration',
            'minFinishDuration',
            'warnBeforeFocusStart',
            'warnBeforeStop',
            'returnToTimerOnSessionEnd',
        ];
        for (const setting of settings) {
            // @ts-ignore
            expect(state[setting]).toEqual(oldState[setting]);
        }
    });

    // Regression: every pointer event committed the whole settings table, one
    // transaction plus fsync per event.
    it('writes a dragged duration slider once, after the drag has settled', async () => {
        jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask'] });
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        const stored = async () =>
            (await dbs.settingDB.findOne({ name: 'setting' }))?.focusDuration;
        const before = await stored();

        // What one drag sends: a value per frame, all inside the debounce
        // window. Each of these used to be its own commit -- the settings
        // repository rewrites the whole table on every update, so the write is
        // a transaction plus an fsync, per pointer event.
        for (let minutes = 20; minutes <= 40; minutes++) {
            actions.setFocusDuration(minutes * 60)(dispatch);
        }

        // The page follows at once (the timer reads the store)...
        expect(state.focusDuration).toBe(40 * 60);
        // ...the table still holds the previous value...
        expect(await stored()).toBe(before);

        // ...and is written once the thumb has come to rest.
        await jest.advanceTimersByTimeAsync(400);
        expect(await stored()).toBe(40 * 60);
    });

    it('persists the reminder sound settings and reads them back', async () => {
        jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask'] });
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        await actions.setWorkSoundPath('C:\\sounds\\rain.mp3')(dispatch);
        await actions.setShortBreakSoundPath('C:\\sounds\\short.wav')(dispatch);
        await actions.setLongBreakSoundPath('C:\\sounds\\long.wav')(dispatch);
        await actions.setWorkSoundEnabled(false)(dispatch);
        await actions.setShortBreakSoundEnabled(false)(dispatch);
        await actions.setLongBreakSoundEnabled(false)(dispatch);
        await actions.setSoundVolume(0.25)(dispatch);
        await actions.setDesktopNotification(false)(dispatch);

        // The volume is a slider setting: its write lands after the drag.
        await jest.advanceTimersByTimeAsync(400);

        state = { ...defaultState };
        await actions.fetchSettings()(dispatch);

        // The object in the assertion names the setting that disagrees.
        expect({
            workSoundPath: state.workSoundPath,
            shortBreakSoundPath: state.shortBreakSoundPath,
            longBreakSoundPath: state.longBreakSoundPath,
            workSoundEnabled: state.workSoundEnabled,
            shortBreakSoundEnabled: state.shortBreakSoundEnabled,
            longBreakSoundEnabled: state.longBreakSoundEnabled,
            soundVolume: state.soundVolume,
            desktopNotification: state.desktopNotification,
        }).toEqual({
            workSoundPath: 'C:\\sounds\\rain.mp3',
            shortBreakSoundPath: 'C:\\sounds\\short.wav',
            longBreakSoundPath: 'C:\\sounds\\long.wav',
            workSoundEnabled: false,
            shortBreakSoundEnabled: false,
            longBreakSoundEnabled: false,
            soundVolume: 0.25,
            desktopNotification: false,
        });
    });

    it('removes the stored file when a row goes back to the default chime', async () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        const stored = async () =>
            (await dbs.settingDB.findOne({ name: 'setting' }))?.workSoundPath;

        await actions.setWorkSoundPath('C:\\sounds\\rain.mp3')(dispatch);
        expect(await stored()).toBe('C:\\sounds\\rain.mp3');

        await actions.setWorkSoundPath(undefined)(dispatch);
        expect(state.workSoundPath).toBeUndefined();
        // Absence, not an empty string: the next `fetchSettings` has to read
        // this as "use the bundled chime".
        expect(await stored()).toBeUndefined();
    });

    // What makes it fail: a reset that only dispatches the defaults. The store
    // looks right, but `fetchSettings` replays the table, so the next start
    // brings every old value back.
    it('writes the factory settings back and drops the nullable ones', async () => {
        const mainProcess = stubMainProcessSettingsApi();
        const dispatch = (() => undefined) as unknown as Dispatch;

        try {
            await actions.setWorkSoundPath('C:\\sounds\\rain.mp3')(dispatch);
            await actions.resetSettings()(dispatch, () => ({
                timer: { ...defaultState, compact: false },
            }));

            const stored = await dbs.settingDB.findOne({ name: 'setting' });
            // The object names the setting that disagrees, so a failure says
            // which one the reset missed.
            expect({
                focusDuration: stored.focusDuration,
                minFinishDuration: stored.minFinishDuration,
                themeId: stored.themeId,
                followSystemTheme: stored.followSystemTheme,
                workSoundPath: 'workSoundPath' in stored,
            }).toEqual({
                focusDuration: 25 * 60,
                minFinishDuration: 25 * 60,
                themeId: 'light',
                followSystemTheme: true,
                workSoundPath: false,
            });
        } finally {
            mainProcess.restore();
        }
    });

    // A slider drag persists 300ms after its last move. What makes it fail:
    // resetting without dropping that pending write -- it fires afterwards and
    // puts the dragged value back over the factory one.
    it('drops a slider write that is still waiting for its debounce', async () => {
        jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask'] });
        const mainProcess = stubMainProcessSettingsApi();
        let state: TimerState = { ...defaultState, focusDuration: 40 * 60 };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        try {
            actions.setFocusDuration(40 * 60)(dispatch);
            await actions.resetSettings()(dispatch, () => ({ timer: state }));

            // Long past the debounce window: the old value would land here.
            await jest.advanceTimersByTimeAsync(400);

            const stored = (await dbs.settingDB.findOne({ name: 'setting' })).focusDuration;
            expect({ shown: state.focusDuration, stored }).toEqual({
                shown: 25 * 60,
                stored: 25 * 60,
            });
        } finally {
            mainProcess.restore();
        }
    });

    // The log level and the login item live half in the main process; a reset
    // that only cleaned the table would leave them where the user had them.
    it('mirrors the reset to the main process', async () => {
        const { calls, restore } = stubMainProcessSettingsApi();

        try {
            const dispatch = (() => undefined) as unknown as Dispatch;
            await actions.resetSettings()(dispatch, () => ({
                timer: { ...defaultState, compact: false },
            }));

            expect(calls.setLogLevel).toHaveBeenCalledWith('info');
            expect(calls.openAtLogin).toHaveBeenCalledWith(false);
            expect(calls.compactWindow).not.toHaveBeenCalled();
        } finally {
            restore();
        }
    });

    it('ignores a stored screenshot interval in a packaged build', async () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        await actions.setScreenShotInterval(120000)(dispatch);
        expect(state.screenShotInterval).toBe(120000);

        // A packaged build retired the feature; a value persisted by an older
        // version must not restart the capture behind a hidden toggle.
        (window.api as any).isPackaged = true;
        try {
            state = { ...defaultState };
            await actions.fetchSettings()(dispatch);
            expect(state.screenShotInterval).toBeUndefined();
        } finally {
            delete (window.api as any).isPackaged;
        }
    });
});

describe('On timerFinished', () => {
    it('will add data to DB', async () => {
        const record: PomodoroRecord = {
            _id: '_id',
            startTime: new Date().getTime(),
            boardId: generateRandomName(),
            spentTimeInHour: 10,
            switchActivities: [],
            apps: {
                Chrome: {
                    spentTimeInHour: 10,
                    appName: 'Chrome',
                    screenStaticDuration: 5,
                    titleSpentTime: {},
                },
            },
            screenStaticDuration: 5,
            switchTimes: 3,
        };

        const thunk = actions.timerFinished(record);
        await thunk((x) => {
            return x;
        });
        const sessions = await getAllSession();
        const found = sessions.find((v) => v.startTime === record.startTime);
        expect(found).not.toBeUndefined();
    });

    it('applies the board and card the main process wrote', async () => {
        const record: PomodoroRecord = {
            _id: '_apply',
            startTime: new Date().getTime(),
            boardId: 'b-apply',
            spentTimeInHour: 0.25,
            switchActivities: [],
            apps: {},
            screenStaticDuration: 0,
            switchTimes: 1,
        };
        await dbs.kanbanDB.insert({
            _id: 'b-apply',
            name: 'Board',
            description: '',
            lists: [],
            focusedList: '',
            doneList: '',
            relatedSessions: [],
            spentHours: 0,
        });
        await dbs.cardsDB.insert({
            _id: 'c-apply',
            title: 'Card',
            content: '',
            sessionIds: [],
            spentTimeInHour: { estimated: 0, actual: 0 },
        });

        const dispatched: any[] = [];
        await actions.timerFinished(
            record,
            'c-apply'
        )(((action: any) => {
            dispatched.push(action);
            return action;
        }) as unknown as Dispatch);

        const applied = dispatched.find(
            (action) => action.type === '[Kanban]APPLY_FINISHED_SESSION'
        );
        expect(applied.payload.board.spentHours).toBe(0.25);
        expect(applied.payload.board.relatedSessions).toEqual(['_apply']);
        expect(applied.payload.card.sessionIds).toEqual(['_apply']);
        expect(applied.payload.card.spentTimeInHour.actual).toBe(0.25);
    });

    // Regression: the insert error was swallowed and the board/card were
    // credited anyway, so the store showed hours the database never received.
    it('credits nothing and says so when the session cannot be saved', async () => {
        const record: PomodoroRecord = {
            _id: '_failed',
            startTime: new Date().getTime(),
            boardId: 'b-failed',
            spentTimeInHour: 0.25,
            switchActivities: [],
            apps: {},
            screenStaticDuration: 0,
            switchTimes: 1,
        };
        await dbs.kanbanDB.insert({
            _id: 'b-failed',
            name: 'Board',
            description: '',
            lists: [],
            focusedList: '',
            doneList: '',
            relatedSessions: [],
            spentHours: 1,
        });
        await dbs.cardsDB.insert({
            _id: 'c-failed',
            title: 'Card',
            content: '',
            sessionIds: [],
            spentTimeInHour: { estimated: 0, actual: 0 },
        });
        const spy = jest
            .spyOn((window as any).api, 'recordFinishedSession')
            .mockRejectedValue(new Error('disk full'));
        const dataFailure = jest.fn();
        (window as any).api.reportDataFailure = dataFailure;
        // The failure path logs on purpose; the console gate treats any
        // unexpected output as a test failure, so silence it here only.
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const dispatched: any[] = [];
            await actions.timerFinished(
                record,
                'c-failed'
            )(((action: any) => {
                dispatched.push(action);
                return action;
            }) as unknown as Dispatch);

            // The timer still advances, but the store must not show hours the
            // database never received.
            expect(dispatched.map((action) => action.type)).not.toContain(
                '[Kanban]APPLY_FINISHED_SESSION'
            );
            // A lost record is persistent news: a notice, not a toast that is
            // gone before a user in the mini strip or away from the machine
            // ever sees it.
            expect(feedback.notice).toHaveBeenCalledTimes(1);
            const notice = (feedback.notice as jest.Mock).mock.calls[0][0];
            expect(notice).toMatchObject({ kind: 'error', title: 'Data was not saved' });
            expect(renderToStaticMarkup(notice.description)).toContain(t('timer.saveFailed'));
            // The lost record has to leave a trace in data.log: the toast is
            // gone in a second and the database has nothing to read afterwards.
            expect(dataFailure).toHaveBeenCalledWith(
                expect.objectContaining({
                    scope: 'timer.finished-session',
                    message: 'disk full',
                    context: expect.stringContaining('_id=_failed'),
                })
            );
        } finally {
            spy.mockRestore();
            delete (window as any).api.reportDataFailure;
            errorSpy.mockRestore();
        }

        const sessions = await getAllSession();
        expect(sessions.find((v) => v._id === '_failed')).toBeUndefined();
        const board = await dbs.kanbanDB.findOne({ _id: 'b-failed' });
        expect(board.spentHours).toBe(1);
        expect(board.relatedSessions).toEqual([]);
        const card = await dbs.cardsDB.findOne({ _id: 'c-failed' });
        expect(card.sessionIds).toEqual([]);
        expect(card.spentTimeInHour.actual).toBe(0);
    });
});

describe('getFocusStartWarning', () => {
    it('warns when no board is selected', () => {
        expect(getFocusStartWarning(undefined, {}, {}, {})).toMatchObject({
            kind: 'no-board',
        });
    });

    it('warns when the selected board is missing', () => {
        expect(getFocusStartWarning('gone', {}, {}, {})).toMatchObject({
            kind: 'no-board',
        });
    });

    it('warns when In Progress is empty', () => {
        const boardId = 'board';
        expect(
            getFocusStartWarning(
                boardId,
                {
                    [boardId]: {
                        _id: boardId,
                        name: 'board',
                        description: '',
                        lists: ['list'],
                        focusedList: 'list',
                        doneList: 'done',
                        relatedSessions: [],
                        spentHours: 0,
                    },
                },
                {
                    list: { _id: 'list', title: 'In Progress', cards: [] },
                    done: { _id: 'done', title: 'Done', cards: [] },
                },
                {}
            )
        ).toMatchObject({ kind: 'no-focus-cards' });
    });

    it('warns when In Progress points at a missing list', () => {
        const boardId = 'board';
        expect(
            getFocusStartWarning(
                boardId,
                {
                    [boardId]: {
                        _id: boardId,
                        name: 'board',
                        description: '',
                        lists: ['list'],
                        focusedList: 'list',
                        doneList: 'done',
                        relatedSessions: [],
                        spentHours: 0,
                    },
                },
                {},
                {}
            )
        ).toMatchObject({ kind: 'no-focus-cards' });
    });

    it('ignores stale card ids when checking In Progress', () => {
        const boardId = 'board';
        expect(
            getFocusStartWarning(
                boardId,
                {
                    [boardId]: {
                        _id: boardId,
                        name: 'board',
                        description: '',
                        lists: ['list'],
                        focusedList: 'list',
                        doneList: 'done',
                        relatedSessions: [],
                        spentHours: 0,
                    },
                },
                {
                    list: { _id: 'list', title: 'In Progress', cards: ['gone'] },
                },
                {}
            )
        ).toMatchObject({ kind: 'no-focus-cards' });
    });

    it('stays silent when In Progress has a card', () => {
        const boardId = 'board';
        expect(
            getFocusStartWarning(
                boardId,
                {
                    [boardId]: {
                        _id: boardId,
                        name: 'board',
                        description: '',
                        lists: ['list'],
                        focusedList: 'list',
                        doneList: 'done',
                        relatedSessions: [],
                        spentHours: 0,
                    },
                },
                {
                    list: { _id: 'list', title: 'In Progress', cards: ['card'] },
                },
                {
                    card: {
                        _id: 'card',
                        title: 'task',
                        content: '',
                        sessionIds: [],
                        spentTimeInHour: { estimated: 1, actual: 0 },
                    },
                }
            )
        ).toBeUndefined();
    });
});

describe('getFocusStartWarningIfEnabled', () => {
    it('warns when reminders are on', () => {
        expect(getFocusStartWarningIfEnabled(true, undefined, {}, {}, {})).toMatchObject({
            kind: 'no-board',
        });
    });

    it('stays silent when reminders were turned off', () => {
        expect(getFocusStartWarningIfEnabled(false, undefined, {}, {}, {})).toBeUndefined();
    });

    it('offers an opt-out check box label', () => {
        expect(t('timer.warning.dontRemindAgain')).toMatch(/don't remind/i);
    });
});

describe('label palette setting', () => {
    const run = () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        return { state: () => state, dispatch };
    };

    it('normalizes the palette before storing and dispatching it', async () => {
        const { state, dispatch } = run();

        await actions.setLabelColors(['#FFF', 'not-a-colour'])(dispatch);

        expect({ slot0: state().labelColors[0], slot1: state().labelColors[1] }).toEqual({
            slot0: '#ffffff',
            slot1: LABEL_COLORS[1],
        });
        const stored = await dbs.settingDB.findOne({ name: 'setting' });
        expect(stored.labelColors).toEqual(state().labelColors);
    });

    it('reads the palette back after a restart', async () => {
        const { dispatch } = run();
        await actions.setLabelColors(['#112233', '#445566'])(dispatch);

        let reloaded: TimerState = { ...defaultState };
        const reloadDispatch = ((action: any) => {
            reloaded = reducer(reloaded, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(reloadDispatch);

        expect(reloaded.labelColors.slice(0, 2)).toEqual(['#112233', '#445566']);
    });

    // Regression: an install from before the palette existed has no
    // `labelColors` row. `fetchSettings` must leave the value it was given
    // alone, or every launch would wipe the user's palette back to factory.
    it('keeps the current palette when the stored row has no labelColors', async () => {
        await dbs.settingDB.update(
            { name: 'setting' },
            { $unset: { labelColors: true } },
            { upsert: true }
        );

        const current = ['#123456', ...LABEL_COLORS.slice(1)];
        let state: TimerState = { ...defaultState, labelColors: current };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(dispatch);

        expect(state.labelColors).toEqual(current);
    });

    it('normalizes a hand-edited palette when reading it back', async () => {
        await dbs.settingDB.update(
            { name: 'setting' },
            { $set: { labelColors: ['#ABC', 'rgba(1, 2, 3, 1)'] } },
            { upsert: true }
        );

        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(dispatch);

        expect({
            slot0: state.labelColors[0],
            slot1: state.labelColors[1],
            length: state.labelColors.length,
        }).toEqual({
            slot0: '#aabbcc',
            slot1: LABEL_COLORS[1],
            length: LABEL_COLOR_SLOTS,
        });
    });

    it('restores the factory palette on reset', async () => {
        const mainProcess = stubMainProcessSettingsApi();
        const dispatch = (() => undefined) as unknown as Dispatch;
        try {
            await actions.setLabelColors(['#112233', ...LABEL_COLORS.slice(1)])(dispatch);
            await actions.resetSettings()(dispatch, () => ({
                timer: { ...defaultState, compact: false },
            }));

            const stored = await dbs.settingDB.findOne({ name: 'setting' });
            expect(stored.labelColors).toEqual([...LABEL_COLORS, null, null, null, null, null]);
        } finally {
            mainProcess.restore();
        }
    });
});

describe('board colour palette setting', () => {
    const factory = [...LABEL_COLORS, null, null, null, null, null];
    const run = () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        return { state: () => state, dispatch };
    };

    it('starts with the ten factory colours and five empty slots', () => {
        expect(defaultState.boardColorPalette).toEqual(factory);
    });

    it('persists and restores the board palette independently from the label palette', async () => {
        const { state, dispatch } = run();
        const next = factory.slice();
        next[0] = '#112233';
        next[10] = '#abcdef';

        await actions.setBoardColorPalette(next)(dispatch);

        expect({
            slot0: state().boardColorPalette[0],
            slot10: state().boardColorPalette[10],
        }).toEqual({
            slot0: '#112233',
            slot10: '#abcdef',
        });
        expect(state().labelColors).toEqual(defaultState.labelColors);
        const stored = await dbs.settingDB.findOne({ name: 'setting' });
        expect(stored.boardColorPalette).toEqual(state().boardColorPalette);

        // Changing the label palette must not touch the board palette.
        const boardBefore = state().boardColorPalette;
        await actions.setLabelColors(['#445566'])(dispatch);
        expect(state().boardColorPalette).toEqual(boardBefore);
        expect(state().boardColorPalette[0]).toBe('#112233');

        let reloaded: TimerState = { ...defaultState };
        const reloadDispatch = ((action: any) => {
            reloaded = reducer(reloaded, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(reloadDispatch);
        expect(reloaded.boardColorPalette).toEqual(state().boardColorPalette);
    });

    it('normalizes a hand-edited board palette when reading it back', async () => {
        await dbs.settingDB.update(
            { name: 'setting' },
            { $set: { boardColorPalette: ['#ABC', 'rgba(1, 2, 3, 1)'] } },
            { upsert: true }
        );
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        await actions.fetchSettings()(dispatch);

        expect({
            slot0: state.boardColorPalette[0],
            slot1: state.boardColorPalette[1],
            slot10: state.boardColorPalette[10],
            length: state.boardColorPalette.length,
        }).toEqual({
            slot0: '#aabbcc',
            slot1: LABEL_COLORS[1],
            slot10: null,
            length: LABEL_COLOR_SLOTS,
        });
    });

    it('restores the factory board palette on reset', async () => {
        const mainProcess = stubMainProcessSettingsApi();
        const dispatch = (() => undefined) as unknown as Dispatch;
        try {
            const next = factory.slice();
            next[0] = '#112233';
            await actions.setBoardColorPalette(next)(dispatch);
            await actions.resetSettings()(dispatch, () => ({
                timer: { ...defaultState, compact: false },
            }));

            const stored = await dbs.settingDB.findOne({ name: 'setting' });
            expect(stored.boardColorPalette).toEqual(factory);
        } finally {
            mainProcess.restore();
        }
    });
});

describe('autoDownload setting', () => {
    // The default is the background download magpie starts as soon as it finds
    // a release; switching to opt-in has to change this expectation on purpose.
    it('downloads updates by default', () => {
        expect(defaultState.autoDownload).toBe(true);
    });

    it('persists the auto-download choice', async () => {
        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        await actions.setAutoDownload(false)(dispatch);
        expect(state.autoDownload).toBe(false);

        // The store is not the record: read the row back the way a launch does.
        state = { ...defaultState };
        await actions.fetchSettings()(dispatch);
        expect(state.autoDownload).toBe(false);
    });

    it('keeps the default when an older install has no stored value', async () => {
        // Upgrades carry rows written before this field existed; `fetchSettings`
        // has to leave the factory default alone rather than write `undefined`.
        await dbs.settingDB.update(
            { name: 'setting' },
            { $set: { name: 'setting' } },
            { upsert: true }
        );
        await dbs.settingDB.update(
            { name: 'setting' },
            { $unset: { autoDownload: true } },
            { upsert: true }
        );

        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(dispatch);

        expect(state.autoDownload).toBe(true);
    });

    it('knows when the stored settings have been read', async () => {
        // The renderer's defaults are not the user's values; a background
        // download must wait until the row has been replayed.
        expect(defaultState.settingsLoaded).toBe(false);

        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;
        await actions.fetchSettings()(dispatch);

        expect(state.settingsLoaded).toBe(true);
    });
});

describe('chartUsesBoardColors setting', () => {
    it('is on by default and persists the toggle', async () => {
        expect(defaultState.chartUsesBoardColors).toBe(true);

        let state: TimerState = { ...defaultState };
        const dispatch = ((action: any) => {
            state = reducer(state, action);
        }) as unknown as Dispatch;

        await actions.setChartUsesBoardColors(false)(dispatch);
        expect(state.chartUsesBoardColors).toBe(false);
        expect((await dbs.settingDB.findOne({ name: 'setting' })).chartUsesBoardColors).toBe(false);

        await actions.fetchSettings()(dispatch);
        expect(state.chartUsesBoardColors).toBe(false);
    });

    it('resets to on without touching board marks', async () => {
        const mainProcess = stubMainProcessSettingsApi();
        const boardId = `reset-marks-${Date.now()}`;
        try {
            await dbs.kanbanDB.insert({
                _id: boardId,
                name: 'Marked board',
                description: '',
                lists: [],
                focusedList: '',
                doneList: '',
                relatedSessions: [],
                spentHours: 0,
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'stripe',
            } as any);
            await actions.setChartUsesBoardColors(false)((() => undefined) as unknown as Dispatch);
            await actions.resetSettings()((() => undefined) as unknown as Dispatch, () => ({
                timer: { ...defaultState, compact: false },
            }));

            const stored = await dbs.settingDB.findOne({ name: 'setting' });
            expect(stored.chartUsesBoardColors).toBe(true);
            const board = await dbs.kanbanDB.findOne({ _id: boardId });
            expect({
                icon: board.icon,
                color: board.color,
                colorStyle: board.colorStyle,
            }).toEqual({ icon: 'read', color: '#f2d600', colorStyle: 'stripe' });
        } finally {
            await dbs.kanbanDB.remove({ _id: boardId });
            mainProcess.restore();
        }
    });
});
