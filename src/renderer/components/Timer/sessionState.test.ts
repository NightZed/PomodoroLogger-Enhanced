import {
    countdownSeconds,
    effectiveMinFinishDuration,
    elapsedSeconds,
    focusedSeconds,
    hasSession,
    isFinishTooEarly,
    namedSessionAction,
    nextTickDelay,
    progressPercent,
    reminderSound,
    ringProgress,
    sessionRemainingMs,
    trayMenuItems,
    trayProgress,
    trayProgressSteps,
    trayTooltip,
    TrayActionKey,
    TrayMenuItem,
    TrayState,
    TrayTooltipState,
    ReminderState,
} from './sessionState';
import { setActiveLanguage } from '../../i18n/runtime';

const state = (over: Partial<TrayState> = {}): TrayState => ({
    isRunning: false,
    isFocusing: true,
    targetTime: undefined,
    sessionEnding: false,
    focusDuration: 25 * 60,
    minFinishDuration: 10 * 60,
    ...over,
});

describe('hasSession', () => {
    it('is true while the timer is running', () => {
        expect(hasSession(state({ isRunning: true }))).toBe(true);
        expect(hasSession(state({ isRunning: true, targetTime: 1560000000000 }))).toBe(true);
    });

    it('stays true while a paused session still has time left', () => {
        // Pausing keeps `targetTime`, which is what makes the Finish button and
        // the mode-switch guard agree at any point of a session.
        expect(hasSession(state({ targetTime: 1560000000000 }))).toBe(true);
    });

    it('is false only once the session was cleared or finished', () => {
        expect(hasSession(state())).toBe(false);
        expect(hasSession(state({ targetTime: 0 }))).toBe(false);
    });
});

describe('isFinishTooEarly', () => {
    it('blocks a focus session that is younger than the configured minimum', () => {
        // The guard the settings page configures (`minFinishDuration`), which
        // used to be a hard coded 10 minutes in `Timer.onFinishButtonClick`.
        expect(isFinishTooEarly(0, 600)).toBe(true);
        expect(isFinishTooEarly(599, 600)).toBe(true);
    });

    it('lets a session finish once it reached the minimum, boundary included', () => {
        expect(isFinishTooEarly(600, 600)).toBe(false);
        expect(isFinishTooEarly(601, 600)).toBe(false);
    });

    it('never blocks when the minimum is 0', () => {
        // "Finish at any time" is the settings page's off switch; it must not
        // need a special case at the call site.
        expect(isFinishTooEarly(0, 0)).toBe(false);
        expect(isFinishTooEarly(1, 0)).toBe(false);
    });
});

describe('effectiveMinFinishDuration', () => {
    it('keeps a minimum that fits the focus session it guards', () => {
        expect(effectiveMinFinishDuration(5 * 60, 25 * 60)).toBe(5 * 60);
        // The focus session itself is a legal minimum: only the natural end of
        // the session can finish it then.
        expect(effectiveMinFinishDuration(25 * 60, 25 * 60)).toBe(25 * 60);
    });

    it('caps a minimum that is longer than the focus session', () => {
        // 30 minutes can never be reached before a 25 minute session ends by
        // itself, so the focus duration is what applies -- the stored setting
        // is not rewritten, it applies again once the focus duration allows it.
        expect(effectiveMinFinishDuration(30 * 60, 25 * 60)).toBe(25 * 60);
        // A 50 minute focus session allows a 40 minute minimum after all.
        expect(effectiveMinFinishDuration(40 * 60, 50 * 60)).toBe(40 * 60);
    });
});

describe('focusedSeconds', () => {
    it('is the plain elapsed time while the session was never extended', () => {
        expect(focusedSeconds(0, 0)).toBe(0);
        expect(focusedSeconds(5 * 60, 0)).toBe(5 * 60);
    });

    it('adds back the minutes the +5/+10 extension rewound the clock by', () => {
        // A 25 minute session extended by 5 on the ending mask: the elapsed
        // formula reports 25 - 5 = 20 minutes (the extension only grows
        // `remaining`), while the session really focused 25 -- the very value
        // `onSessionConfirmed` writes into `spentTimeInHour`.
        expect(focusedSeconds(20 * 60, 5)).toBe(25 * 60);
        // Extensions accumulate over several rounds of the ending mask: once
        // the second extension (+10 after the +5) runs out, the elapsed
        // formula is back at the full 25 minutes and the session has focused
        // 40 in total.
        expect(focusedSeconds(25 * 60, 5 + 10)).toBe(40 * 60);
    });
});

// The dev clock: `targetTime` counts down in wall time, compressed 120x
// outside production (see `timeScale` in config.ts), while durations and
// statistics are nominal. These three helpers are the only place the two
// meet; scale 1 stands for production, 120 for the debug clock.
describe('countdownSeconds', () => {
    it('reads the wall-clock span back as the nominal countdown', () => {
        // A fresh 25 minute dev session holds 12.5s of wall time but must
        // show 25:00, not 00:13.
        expect(countdownSeconds((25 * 60 * 1000) / 120, 120)).toBe(25 * 60);
        // Halfway through, half the nominal duration is left: 6.25s of
        // wall time remain of the 12.5s session.
        expect(countdownSeconds(6250, 120)).toBe(12 * 60 + 30);
    });

    it('is a plain seconds conversion in production', () => {
        expect(countdownSeconds(25 * 60 * 1000, 1)).toBe(25 * 60);
        expect(countdownSeconds(1500, 1)).toBe(2);
    });

    it('goes negative once the clock ran out, which is what ends the session', () => {
        expect(countdownSeconds(-600, 120)).toBeLessThan(0);
        expect(countdownSeconds(-600, 1)).toBeLessThan(0);
    });
});

describe('nextTickDelay', () => {
    // A fixed 25 minute session, so the assertions never depend on "now".
    const END = 1_700_001_500_000;
    const START = END - 25 * 60 * 1000;

    it('lands on the moment the displayed second changes', () => {
        const delay = nextTickDelay(START, END, 1);

        expect(countdownSeconds(END - START, 1)).toBe(1500);
        expect(countdownSeconds(END - (START + delay), 1)).toBe(1499);
        // `countdownSeconds` rounds to seconds, so 25:00 flips when 1499.5s are
        // left -- 500ms after the start, not at the next fixed poll.
        expect(delay).toBeGreaterThanOrEqual(500);
        expect(delay).toBeLessThan(510);
    });

    it('re-aims at the boundary after a late tick instead of carrying the delay forward', () => {
        // Regression: a fixed 500ms poll carried this tick's lateness into the
        // next one; with the phase near a second boundary, adjacent seconds
        // were shown for 0.5s and 1.5s ("speeds up, then slows down").
        const first = nextTickDelay(START, END, 1);
        // This tick took 180ms longer than planned (a repaint, a GC).
        const late = START + first + 180;
        const second = nextTickDelay(late, END, 1);

        // The next flip still lands on the 1500ms boundary, not at 1682ms.
        expect(late + second).toBeGreaterThanOrEqual(START + 1500);
        expect(late + second).toBeLessThan(START + 1510);
        expect(countdownSeconds(END - (late + second), 1)).toBe(1498);
    });

    it('converts the boundary into wall time on a scaled dev clock', () => {
        // At 120x, 500 nominal ms are 4.17ms of wall time.
        const now = END - (25 * 60 * 1000) / 120;
        const delay = nextTickDelay(now, END, 120);

        expect(countdownSeconds(END - (now + delay), 120)).toBe(1499);
        expect(delay).toBeGreaterThanOrEqual(500 / 120);
        expect(delay).toBeLessThan(500 / 120 + 10);
    });
});

describe('progressPercent', () => {
    it('starts at 0% and reaches 100% at the end, dev clock included', () => {
        // The old formula divided the compressed span by the nominal
        // duration, pinning a dev session at 100 - 100/120 = 99.17% from the
        // very first tick.
        expect(progressPercent((25 * 60 * 1000) / 120, 120, 25 * 60)).toBeCloseTo(0, 5);
        expect(progressPercent(0, 120, 25 * 60)).toBe(100);
    });

    it('counts extension minutes in the denominator', () => {
        // 25 minutes run, +5 extended: the 5 remaining minutes of wall time
        // are 5/30 of the extended session.
        expect(progressPercent((5 * 60 * 1000) / 120, 120, 30 * 60)).toBeCloseTo(
            100 - (100 * 5) / 30,
            5
        );
    });

    it('is the original formula in production', () => {
        expect(progressPercent(25 * 60 * 1000, 1, 25 * 60)).toBeCloseTo(0, 5);
        expect(progressPercent(0, 1, 25 * 60)).toBe(100);
    });
});

describe('elapsedSeconds', () => {
    it('reports nominal elapsed time on the dev clock', () => {
        // A session that just started has NOT almost finished: the old
        // `duration - rawSeconds` reported ~24.8 minutes of a 25 minute
        // session the moment it began, which let Finish through the
        // minimum-time guard immediately.
        expect(elapsedSeconds((25 * 60 * 1000) / 120, 120, 25 * 60)).toBe(0);
        // Halfway: 12.5 minutes of 25 (6.25s of wall time left of 12.5s).
        expect(elapsedSeconds(6250, 120, 25 * 60)).toBe(12 * 60 + 30);
    });

    it('reaches the full duration when the clock runs out', () => {
        expect(elapsedSeconds(0, 120, 25 * 60)).toBe(25 * 60);
        expect(elapsedSeconds(0, 1, 25 * 60)).toBe(25 * 60);
    });
});

describe('sessionRemainingMs', () => {
    // Production clock (scale 1) throughout: the helper deals with raw ms and
    // the dev scale only enters one layer down, in `elapsedSeconds`.
    const duration = 25 * 60 * 1000;
    const now = 1560000000000;

    it('reads the live wall clock while the session runs', () => {
        expect(
            sessionRemainingMs(
                { isRunning: true, isFocusing: true, targetTime: now + duration },
                now
            )
        ).toBe(duration);
        expect(
            sessionRemainingMs(
                { isRunning: true, isFocusing: true, targetTime: now + duration / 2 },
                now
            )
        ).toBe(duration / 2);
    });

    it('is frozen at the paused remainder, no matter how long the pause lasts', () => {
        // Paused 10 minutes into a 25 minute session: `pauseTimer` froze the
        // 15 minute remainder into `leftTime` while `targetTime` stayed put.
        // The old `targetTime - now` kept shrinking through the pause -- after
        // 20 minutes of pausing it read -5 minutes, i.e. an elapsed of 30
        // minutes: the pause itself counted as focus time, which let a Finish
        // here pass the 10 minute minimum and write 30 minutes into a rotten
        // record's `spentTimeInHour`.
        const paused = {
            isRunning: false,
            isFocusing: true,
            targetTime: now + 15 * 60 * 1000,
            leftTime: 15 * 60 * 1000,
        };
        expect(sessionRemainingMs(paused, now)).toBe(15 * 60 * 1000);
        // 20 minutes later, the wall clock has moved; the remainder has not.
        expect(sessionRemainingMs(paused, now + 20 * 60 * 1000)).toBe(15 * 60 * 1000);
    });

    it('keeps the elapsed time below the duration across a pause (Finish guard)', () => {
        // The regression the fix exists for, end to end through the helpers:
        // 5 focused minutes + a 20 minute pause must still read 5 focused
        // minutes, not 25 -- and certainly not the 30 the stale clock
        // reported (which unlocked Finish before the minimum was reached).
        const focusedMinutes = 5;
        const pauseMinutes = 20;
        const paused = {
            isRunning: false,
            isFocusing: true,
            targetTime: now + (duration - focusedMinutes * 60 * 1000),
            leftTime: duration - focusedMinutes * 60 * 1000,
        };
        const elapsed = elapsedSeconds(
            sessionRemainingMs(paused, now + pauseMinutes * 60 * 1000),
            1,
            25 * 60
        );
        expect(elapsed).toBe(focusedMinutes * 60);
        expect(isFinishTooEarly(elapsed, 10 * 60)).toBe(true);
    });

    it('falls back to the wall clock for a paused session without a frozen remainder', () => {
        // Defensive: `pauseTimer` always stores `leftTime` alongside
        // `targetTime`, so this shape should not occur -- but if it does,
        // the raw clock still answers instead of throwing.
        expect(
            sessionRemainingMs(
                { isRunning: false, isFocusing: true, targetTime: now + duration },
                now
            )
        ).toBe(duration);
    });

    it('is zero without a session', () => {
        expect(sessionRemainingMs({ isRunning: false, isFocusing: true }, now)).toBe(0);
    });

    it('reads the re-anchored clock after resuming', () => {
        // `continueTimer` rewrites `targetTime = now + leftTime`, so a resume
        // picks the counting back up from the frozen remainder.
        const resumed = {
            isRunning: true,
            isFocusing: true,
            targetTime: now + 15 * 60 * 1000,
            leftTime: 15 * 60 * 1000,
        };
        expect(sessionRemainingMs(resumed, now)).toBe(15 * 60 * 1000);
    });
});

describe('namedSessionAction', () => {
    it('does nothing when the session it names is already running', () => {
        expect(namedSessionAction(state({ isRunning: true }), true)).toBe('nothing');
        expect(namedSessionAction(state({ isRunning: true, isFocusing: false }), false)).toBe(
            'nothing'
        );
    });

    it('refuses to replace a running session of the other type', () => {
        expect(namedSessionAction(state({ isRunning: true, isFocusing: false }), true)).toBe(
            'refuse'
        );
        expect(namedSessionAction(state({ isRunning: true }), false)).toBe('refuse');
    });

    it('resumes the named session while it is paused', () => {
        expect(namedSessionAction(state({ targetTime: 1560000000000 }), true)).toBe('resume');
        expect(
            namedSessionAction(state({ isFocusing: false, targetTime: 1560000000000 }), false)
        ).toBe('resume');
    });

    it('starts the named session when there is nothing to resume', () => {
        expect(namedSessionAction(state(), true)).toBe('start');
        expect(namedSessionAction(state({ isFocusing: false }), false)).toBe('start');
    });

    it('starts the named session instead of resuming the paused other one', () => {
        // The tray bug: a paused break was resumed under a warning when the user
        // asked for a focus session (and the other way round).
        expect(
            namedSessionAction(state({ isFocusing: false, targetTime: 1560000000000 }), true)
        ).toBe('start');
        expect(namedSessionAction(state({ targetTime: 1560000000000 }), false)).toBe('start');
    });
});

describe('trayMenuItems', () => {
    const menuOf = (timer: TrayState) => {
        const byKey: { [key: string]: TrayMenuItem } = {};
        trayMenuItems(timer).forEach((item) => (byKey[item.key] = item));
        return byKey as { [key in TrayActionKey]: TrayMenuItem };
    };

    it('opens both sessions while nothing is running and keeps the order', () => {
        expect(trayMenuItems(state()).map((item) => item.key)).toEqual([
            'startFocusing',
            'startBreak',
            'pauseOrContinue',
            'finish',
            'stop',
        ]);

        const menu = menuOf(state());
        expect(menu.startFocusing.enabled).toBe(true);
        expect(menu.startBreak.enabled).toBe(true);
        expect(menu.pauseOrContinue.enabled).toBe(false);
        expect(menu.finish.enabled).toBe(false);
        expect(menu.stop.enabled).toBe(false);
    });

    it('hands the running session over to its own entries', () => {
        const menu = menuOf(state({ isRunning: true }));
        expect(menu.startFocusing.enabled).toBe(false);
        expect(menu.startBreak.enabled).toBe(false);
        expect(menu.pauseOrContinue.label).toBe('Pause');
        expect(menu.pauseOrContinue.enabled).toBe(true);
        expect(menu.finish.enabled).toBe(true);
        expect(menu.stop.enabled).toBe(true);
    });

    it('offers Continue instead of Pause while the session is paused', () => {
        const menu = menuOf(state({ targetTime: 1560000000000 }));
        expect(menu.pauseOrContinue.label).toBe('Continue');
        expect(menu.pauseOrContinue.enabled).toBe(true);
        // Starting something else stays deliberate: the session owns itself.
        expect(menu.startFocusing.enabled).toBe(false);
        expect(menu.startBreak.enabled).toBe(false);
    });

    it('names the minimum focus length in the Finish entry', () => {
        // The native Windows menu has no tooltip, so the reason an early
        // Finish does nothing has to live in the label. The fixture language
        // is pinned to `en-US` by `test/setup-env.js`.
        expect(menuOf(state()).finish.label).toBe('Finish (10min)');
        expect(menuOf(state({ focusDuration: 5 * 60 })).finish.label).toBe('Finish (5min)');
        expect(menuOf(state({ minFinishDuration: 0 })).finish.label).toBe('Finish');
    });

    // Regression: changing focus duration mid-session used to rewrite the
    // label of the session that was already running.
    it('caps the Finish minimum by the duration the session started with', () => {
        // A 25 minute session whose focus setting was raised to 60 mid-session
        // still cannot run longer than 25, so the label has to keep saying 25.
        expect(
            menuOf(
                state({
                    focusDuration: 60 * 60,
                    sessionDuration: 25 * 60,
                    minFinishDuration: 30 * 60,
                })
            ).finish.label
        ).toBe('Finish (25min)');
        // A break's snapshot is the break length; it must not shrink the
        // focus minimum shown in the menu.
        expect(
            menuOf(
                state({
                    isFocusing: false,
                    focusDuration: 25 * 60,
                    sessionDuration: 5 * 60,
                })
            ).finish.label
        ).toBe('Finish (10min)');
    });

    it('keeps the Start entries under the ending mask and greys the rest', () => {
        const menu = menuOf(
            state({ isFocusing: false, targetTime: 1560000000000, sessionEnding: true })
        );
        // The tray is the only channel that can confirm the finished session
        // without restoring the window.
        expect(menu.startFocusing.enabled).toBe(true);
        expect(menu.startBreak.enabled).toBe(true);
        // `targetTime` is still set under the mask, so Continue must not look
        // like it could resume the expired session.
        expect(menu.pauseOrContinue.enabled).toBe(false);
        expect(menu.finish.enabled).toBe(false);
        // The record is already waiting: Stop cannot throw it away.
        expect(menu.stop.enabled).toBe(false);
    });
});

describe('trayTooltip', () => {
    const now = 1_000_000;
    const tooltipState = (over: Partial<TrayTooltipState> = {}): TrayTooltipState => ({
        isRunning: false,
        isFocusing: true,
        iBreak: 0,
        targetTime: undefined,
        leftTime: undefined,
        sessionEnding: false,
        ...over,
    });
    const tooltip = (over: Partial<TrayTooltipState> = {}, scale = 1) =>
        trayTooltip(tooltipState(over), now, scale, 4);

    it('shows the app name while idle', () => {
        expect(tooltip()).toBe('Pomodoro Logger Enhanced');
    });

    it('names the running mode and the remaining whole minutes', () => {
        expect(tooltip({ isRunning: true, targetTime: now + (24 * 60 + 31) * 1000 })).toBe(
            'Focus · 24 min left'
        );
        expect(
            tooltip({
                isFocusing: false,
                iBreak: 1,
                isRunning: true,
                targetTime: now + (4 * 60 + 30) * 1000,
            })
        ).toBe('Short break · 4 min left');
        expect(
            tooltip({
                isFocusing: false,
                iBreak: 4,
                isRunning: true,
                targetTime: now + 15 * 60 * 1000,
            })
        ).toBe('Long break · 15 min left');
    });

    it('keeps the frozen remainder and says paused while paused', () => {
        expect(
            tooltip({
                // `targetTime` is stale while paused; `leftTime` is the frozen remainder.
                targetTime: now - 60_000,
                leftTime: (12 * 60 + 5) * 1000,
            })
        ).toBe('Focus paused · 12 min left');
        expect(
            tooltip({
                isFocusing: false,
                iBreak: 1,
                targetTime: now - 60_000,
                leftTime: (4 * 60 + 30) * 1000,
            })
        ).toBe('Short break paused · 4 min left');
        expect(
            tooltip({
                isFocusing: false,
                iBreak: 0,
                targetTime: now - 60_000,
                leftTime: 14 * 60 * 1000,
            })
        ).toBe('Long break paused · 14 min left');
    });

    it('reads as idle when a confirmed session has no time left', () => {
        // Regression: confirming dismissed the ending mask 50 ms before the
        // debounced save cleared the timer, so the paused branch described an
        // expired session as paused with less than a minute left.
        expect(tooltip({ targetTime: now - 1, leftTime: 0 })).toBe('Pomodoro Logger Enhanced');
        expect(
            tooltip({ isFocusing: false, iBreak: 1, targetTime: now - 1, leftTime: -1000 })
        ).toBe('Pomodoro Logger Enhanced');
    });

    it('reads a compressed dev clock like the countdown does', () => {
        expect(
            tooltip({ isRunning: true, targetTime: now + ((24 * 60 + 31) * 1000) / 120 }, 120)
        ).toBe('Focus · 24 min left');
    });

    it('says less than a minute in the last minute', () => {
        expect(tooltip({ isRunning: true, targetTime: now + 59 * 1000 })).toBe(
            'Focus · less than 1 min left'
        );
    });

    it('names the session waiting for confirmation under the ending mask', () => {
        expect(tooltip({ sessionEnding: true, targetTime: now - 1 })).toBe(
            'Focus finished · awaiting confirmation'
        );
        expect(
            tooltip({ isFocusing: false, iBreak: 1, sessionEnding: true, targetTime: now - 1 })
        ).toBe('Short break finished · awaiting confirmation');
        expect(
            tooltip({ isFocusing: false, iBreak: 0, sessionEnding: true, targetTime: now - 1 })
        ).toBe('Long break finished · awaiting confirmation');
    });

    it('follows the active language', () => {
        setActiveLanguage('zh');
        expect(
            tooltip({
                isFocusing: false,
                iBreak: 1,
                isRunning: true,
                targetTime: now + 4 * 60 * 1000,
            })
        ).toBe('短休中 · 剩余 4 分钟');
        expect(tooltip({ isFocusing: false, iBreak: 0, sessionEnding: true })).toBe(
            '长休结束，等待确认'
        );
    });
});

describe('reminderSound', () => {
    const reminder = (over: Partial<ReminderState> = {}): ReminderState => ({
        isFocusing: true,
        iBreak: 0,
        workSoundPath: undefined,
        workSoundEnabled: true,
        shortBreakSoundPath: undefined,
        shortBreakSoundEnabled: true,
        longBreakSoundPath: undefined,
        longBreakSoundEnabled: true,
        soundVolume: 0.5,
        ...over,
    });

    it('uses the focus file for a finished focus session', () => {
        expect(reminderSound(reminder({ workSoundPath: 'C:\\rain.mp3' }), 4)).toEqual({
            path: 'C:\\rain.mp3',
            volume: 0.5,
        });
    });

    it('uses the short break file for the other breaks', () => {
        expect(
            reminderSound(
                reminder({ isFocusing: false, iBreak: 2, shortBreakSoundPath: 'C:\\short.wav' }),
                4
            )
        ).toEqual({ path: 'C:\\short.wav', volume: 0.5 });
    });

    it('uses the long break file for every fourth break', () => {
        expect(
            reminderSound(
                reminder({ isFocusing: false, iBreak: 4, longBreakSoundPath: 'C:\\long.wav' }),
                4
            )
        ).toEqual({ path: 'C:\\long.wav', volume: 0.5 });
    });

    it('asks for the bundled chime when the row has no file', () => {
        expect(reminderSound(reminder(), 4)).toEqual({ path: undefined, volume: 0.5 });
    });

    const switchedOff: [string, Partial<ReminderState>][] = [
        ['focus', { workSoundEnabled: false }],
        ['short break', { isFocusing: false, iBreak: 2, shortBreakSoundEnabled: false }],
        ['long break', { isFocusing: false, iBreak: 0, longBreakSoundEnabled: false }],
    ];
    it.each(switchedOff)('is silent when the %s row is switched off', (_kind, over) => {
        expect(reminderSound(reminder(over), 4)).toBeUndefined();
    });

    it('is silent at zero volume', () => {
        expect(reminderSound(reminder({ soundVolume: 0 }), 4)).toBeUndefined();
    });
});

describe('trayProgressSteps', () => {
    it('caps a normal session at the 30 step ceiling', () => {
        expect(trayProgressSteps(25 * 60, 1)).toBe(30);
        expect(trayProgressSteps(5 * 60, 1)).toBe(30);
    });

    it('spends at least two seconds of wall time per step on a short session', () => {
        // 40s / 2s = 20: below the ceiling, so the floor decides.
        expect(trayProgressSteps(40, 1)).toBe(20);
        expect(trayProgressSteps(10, 1)).toBe(5);
    });

    it('counts wall time, so the development clock keeps the same IPC rate', () => {
        // 25 nominal minutes at 120x last 12.5 wall seconds: 6 steps, not 30.
        expect(trayProgressSteps(25 * 60, 120)).toBe(6);
    });

    it('never drops below one step', () => {
        expect(trayProgressSteps(1, 1)).toBe(1);
        expect(trayProgressSteps(0, 1)).toBe(1);
    });
});

describe('trayProgress', () => {
    it('fills the wedge in equal steps and reaches 100% only at the end', () => {
        expect(trayProgress(0, 25 * 60, 1)).toBe(0);
        expect(trayProgress(100 / 30, 25 * 60, 1)).toBe(1 / 30);
        expect(trayProgress(100, 25 * 60, 1)).toBe(1);
    });

    it('snaps down, so a step is only shown once the session reached it', () => {
        // Just short of the second 1/30 boundary: still the first step.
        expect(trayProgress(2 * (100 / 30) - 0.01, 25 * 60, 1)).toBe(1 / 30);
    });

    it('turns a short session faster: one minute buys it more steps', () => {
        // Regression: the tray used to repaint on the displayed minute, so
        // every session -- 5 minutes or 25 -- stepped once per 60s and only
        // the step SIZE changed. One minute of a 25 minute focus session is
        // 4% (step 1 of 30); the same minute of a 5 minute break is 20%
        // (step 6 of 30).
        expect(trayProgress((60 / (25 * 60)) * 100, 25 * 60, 1)).toBe(1 / 30);
        expect(trayProgress((60 / (5 * 60)) * 100, 5 * 60, 1)).toBe(6 / 30);
    });
});

describe('ringProgress', () => {
    it('snaps the percentage down to one of its 60 steps', () => {
        // One step is 1.67%, so 3.4% is step 2 and the exact value is never
        // drawn; 5.2% is step 3 (5%).
        expect(ringProgress(3.4)).toBeCloseTo(100 / 30, 6);
        expect(ringProgress(5.2)).toBeCloseTo(5, 6);
    });

    it('reaches 100% only at the end and never exceeds it', () => {
        expect(ringProgress(100)).toBe(100);
        expect(ringProgress(120)).toBe(100);
    });

    it('turns a short session faster: one minute fills the whole dial', () => {
        // 60 steps of a 1 minute session are one second each, so a minute of
        // it is 100%. The same minute of a 25 minute session is 4%, which
        // snaps to step 2 (3.33%) -- the dial cannot show more resolution than
        // that on any duration.
        expect(ringProgress(100)).toBe(100);
        expect(ringProgress(4)).toBeCloseTo(100 / 30, 6);
    });
});
