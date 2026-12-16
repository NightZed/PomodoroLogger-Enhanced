/**
 * What the timer state means for the UI and for the "start the session I name"
 * commands.
 *
 * `TimerState` (see `action.ts`) is read through the small snapshot below, so
 * these predicates stay pure and unit testable; they used to be open coded in
 * the large `Timer` component, where the mode-switch guard, the three layouts
 * and the tray menu drifted apart one bug at a time.
 */
import { t } from '../../i18n';

export interface SessionState {
    isRunning: boolean;
    isFocusing: boolean;
    targetTime?: number;
    /**
     * The remaining wall-clock ms frozen by `pauseTimer` (see the reducer in
     * `action.ts`). `targetTime` is NOT rewritten while paused, so against the
     * moving wall clock it goes stale -- this snapshot is the remainder the
     * pause actually left, and what `continueTimer` re-anchors on resume.
     */
    leftTime?: number;
}

/**
 * Whether a session exists -- the timer is running, or it is paused with time
 * left (`pauseTimer` keeps `targetTime`, see the reducer in `action.ts`).
 *
 * This is the single predicate the three window layouts and the mode-switch
 * guard share, so "the buttons say Finish" and "the mode cannot be switched" can
 * never disagree. It must never be derived from `Timer.state.percent`: that
 * value is snapped to the dial's step grid (see `ringProgress`), so it stays 0
 * until the first step is crossed -- 25 seconds of a 25 minute focus session,
 * a second of a 1 minute one -- and such a check answers "no session" for a
 * session that plainly exists, which used to let Tab silently drop a session
 * that had just been paused.
 */
export function hasSession(timer: SessionState): boolean {
    // `Boolean` rather than `!= null`: a stray 0/NaN counts as "no session",
    // which is how the layouts have always read the value.
    return timer.isRunning || Boolean(timer.targetTime);
}

/**
 * Whether a focus session is still too young for the Finish button.
 *
 * The limit comes from `Setting.minFinishDuration` (set on the settings page,
 * default 10 minutes) and only guards focus sessions -- breaks are finished
 * without asking, see `Timer.onFinishButtonClick`. `0` turns it off, which
 * this comparison answers anyway: a non-negative elapsed time is never below
 * zero, so "no minimum" needs no special case at the call site.
 *
 * `>=` passes, i.e. a session that has run exactly the configured minimum can
 * be finished; that is the boundary the old hard coded `eTime < 600` had.
 */
export function isFinishTooEarly(elapsedSeconds: number, minFinishSeconds: number): boolean {
    return elapsedSeconds < minFinishSeconds;
}

/**
 * The minimum that actually applies to a session: never longer than the focus
 * session it guards (`Setting.focusDuration`).
 *
 * A longer minimum cannot be reached -- the session ends by itself before it,
 * and the elapsed time cannot overshoot the focus duration any more (it is
 * frozen while the clock is paused, see `sessionRemainingMs`), so the focus
 * duration wins. The stored setting is
 * deliberately NOT rewritten when that happens: it is the user's intention,
 * which applies again once the focus duration allows it. Both the Finish guard
 * and the settings page therefore clamp on read, through this one function.
 */
export function effectiveMinFinishDuration(
    minFinishSeconds: number,
    focusDurationSeconds: number
): number {
    return Math.min(minFinishSeconds, focusDurationSeconds);
}

/**
 * The focused time a session has actually produced -- the value the Finish
 * guard compares with the minimum.
 *
 * `Timer.getElapsedTimeInSecond()` is `focusDuration - remaining`, which
 * rewinds by the minutes the ending mask's +5/+10 extension added: an
 * extension only grows `remaining`, never the duration. The finished record
 * counts those minutes though (`Timer.onSessionConfirmed` adds
 * `extendedTimeInMinute` back into `spentTimeInHour`), so this undoes the
 * rewind and puts the guard on the same footing as the statistics -- without
 * it, Finish would be refused right after extending although the session has
 * already focused longer than the minimum.
 */
export function focusedSeconds(elapsedSeconds: number, extendedMinutes: number): number {
    return elapsedSeconds + extendedMinutes * 60;
}

/**
 * Raw wall-clock milliseconds left on the session at `now`.
 *
 * While the timer runs this is the plain `targetTime - now`. While it is
 * PAUSED, `targetTime` is stale -- it keeps its pre-pause value while the wall
 * clock moves on -- so the raw difference would keep shrinking (and go
 * negative) for as long as the pause lasts, reporting paused time as elapsed.
 * That "paused-clock quirk" let a Finish after a long pause pass the
 * minimum-time guard and even write the paused minutes into a rotten record's
 * `spentTimeInHour`. `pauseTimer` freezes the true remainder into `leftTime`;
 * that is what a paused session answers with, so the clock reads frozen until
 * `continueTimer` re-anchors `targetTime` on resume.
 *
 * The consumer is `Timer.getElapsedTimeInSecond` (the Finish guard and the
 * rotten record). The countdown display does not need it: `updateLeftTime`
 * already refuses to tick while `isRunning` is false.
 *
 * (Named `sessionRemainingMs`, not `rawRemainingMs`, so it cannot shadow the
 * `rawRemainingMs` *parameter* of the three dev-clock helpers below.)
 */
export function sessionRemainingMs(timer: SessionState, now: number): number {
    if (timer.isRunning) {
        return timer.targetTime != null ? timer.targetTime - now : 0;
    }

    if (timer.leftTime != null) {
        return timer.leftTime;
    }

    // Defensive: a paused session normally always has `leftTime` (`pauseTimer`
    // sets it whenever `targetTime` exists), so this only covers a foreign or
    // stale state shape -- answer with the wall clock rather than invent one.
    return timer.targetTime != null ? timer.targetTime - now : 0;
}

/**
 * The clock side of the dev time scale (see `timeScale` in `config.ts`).
 *
 * `TimerState.targetTime` counts down in WALL time: outside production the
 * whole span is compressed by `DEBUG_TIME_SCALE`, so a 25 minute session ends
 * after 12.5 seconds. Everything the user configured -- durations, the Finish
 * minimum, the statistics -- is NOMINAL time. The three functions below are
 * the one place where a raw `targetTime - now` span becomes a nominal value,
 * so the countdown, the progress ring and the Finish guard cannot drift apart
 * again; they used to divide the compressed span by the nominal duration
 * directly, which pinned the dev progress ring at ~99% and made a fresh
 * session look almost fully elapsed the moment it started. `scale` is passed
 * in explicitly (production passes 1), keeping these helpers pure.
 */

/** Nominal seconds left on the clock, rounded to the nearest second. */
export function countdownSeconds(rawRemainingMs: number, scale: number): number {
    return Math.floor((rawRemainingMs * scale) / 1000 + 0.5);
}

/**
 * How far past the displayed second's boundary a tick may land.
 *
 * `setTimeout` never fires early and `Date.now()` is truncated to whole ms, so
 * a delay computed to land exactly on the boundary can come back in the same
 * millisecond; a 0 ms re-arm would then spin until the clock moves on. Two ms
 * is invisible on screen and always lands the tick on the new value. It is
 * wall-clock time like the delay itself: at the dev scale a nominal second is
 * only ~8 ms of wall time, so 2 ms is a quarter of it -- still inside the
 * second it belongs to.
 */
const TICK_MARGIN_MS = 2;

/**
 * Milliseconds until the displayed second changes.
 *
 * `countdownSeconds` rounds to the nearest second, so the text flips when the
 * remaining span crosses a half-second mark; this returns the wall-clock
 * distance to the next one. Callers re-arm from the time every tick actually
 * finished, which keeps the flip locked to that boundary instead of to
 * whatever cadence the callback happens to run at (see "倒计时 tick" in
 * `docs/architecture/session.md`).
 */
export function nextTickDelay(now: number, targetTime: number, scale: number): number {
    const rawRemainingMs = targetTime - now;
    const sec = countdownSeconds(rawRemainingMs, scale);
    // The next value (sec - 1) appears at (sec - 0.5) * 1000 nominal ms; the
    // clock counts down in wall time, so the distance is scaled back.
    const nominalToBoundary = rawRemainingMs * scale - (sec - 0.5) * 1000;
    return Math.max(0, nominalToBoundary / scale) + TICK_MARGIN_MS;
}

/**
 * How much of a session of `totalSeconds` -- the nominal duration plus any
 * extension already applied -- is behind us, from 0% at the start to 100%
 * when the clock runs out.
 */
export function progressPercent(
    rawRemainingMs: number,
    scale: number,
    totalSeconds: number
): number {
    return 100 - (rawRemainingMs * scale) / 10 / totalSeconds;
}

/** Nominal seconds a session of `durationSeconds` has been running. */
export function elapsedSeconds(
    rawRemainingMs: number,
    scale: number,
    durationSeconds: number
): number {
    return durationSeconds - countdownSeconds(rawRemainingMs, scale);
}

/**
 * `percent` (0..100) snapped DOWN to the nearest of `steps`, returned as a
 * 0..1 fraction. Both dials fill their last step only when the session ends.
 */
function snapToSteps(percent: number, steps: number): number {
    const step = Math.max(0, Math.min(steps, Math.floor((percent / 100) * steps)));
    return step / steps;
}

/**
 * How many steps the tray dial's progress wedge is divided into.
 *
 * The tray icon is 16 logical px wide (`iconMaker`), i.e. an 8px radius, so a
 * step moves the wedge edge along the rim by `2π * 8 / steps` px. At 30 steps
 * that is ~1.68px: comfortably above the ~1px where rotation stops reading at
 * normal viewing distance. Finer steps cost a canvas raster plus an IPC round
 * trip each while their edge moves less than a pixel, which looks like a
 * stalled dial.
 *
 * 30 rather than 40 also divides the configured durations evenly: 25 minutes
 * is 50s a step and 5 minutes is 10s, so a step boundary never falls in the
 * middle of a displayed second.
 */
export const TRAY_PROGRESS_STEPS = 30;

/**
 * Shortest wall time between two tray repaints.
 *
 * A step count bounded only by `TRAY_PROGRESS_STEPS` would repaint a 30 second
 * session every second (30 steps, one per second). It is wall time, not
 * nominal, because it exists to bound the IPC rate -- and the development
 * clock compresses wall time by `DEBUG_TIME_SCALE`.
 */
export const TRAY_PROGRESS_MIN_INTERVAL_MS = 2000;

/** How many steps `totalSeconds` gets: at most `TRAY_PROGRESS_STEPS`, fewer
 * when the session is too short to spend `TRAY_PROGRESS_MIN_INTERVAL_MS` on
 * each of them. Never zero -- the wedge still has to reach 100% at the end. */
export function trayProgressSteps(totalSeconds: number, scale: number): number {
    const wallMs = (Math.max(totalSeconds, 1) * 1000) / Math.max(scale, 1);
    const steps = Math.floor(wallMs / TRAY_PROGRESS_MIN_INTERVAL_MS);
    return Math.max(1, Math.min(TRAY_PROGRESS_STEPS, steps));
}

/**
 * The progress actually drawn on the tray dial: `percent` snapped DOWN to the
 * nearest of `trayProgressSteps`, so consecutive steps are worth the same
 * angle.
 *
 * Snapping is what keeps the repaint rate bounded while the wedge still fills
 * the whole session: the last step ends at 100% exactly when the session does.
 * Callers repaint when the returned value changes, so one step lasts
 * `totalSeconds / steps` -- a five minute break visibly turns five times
 * faster than a 25 minute focus session, which is the whole point. The old
 * code repainted on the displayed minute instead: a step every 60s whatever
 * the session length, so only the step SIZE changed.
 */
export function trayProgress(percent: number, totalSeconds: number, scale: number): number {
    return snapToSteps(percent, trayProgressSteps(totalSeconds, scale));
}

/**
 * Steps the main dial is divided into: the 300px circle of the normal layout
 * and the 240px one of the compact layout share this number.
 *
 * Fixed, not derived from the session length. A 60th of the ring is ~14.4px on
 * the normal layout (~11.6px on the compact one), which reads clearly at any
 * duration, and 60 is the coarsest count that still gives a one minute session
 * one step per second. The trade-off runs the other way for a long session --
 * 25 minutes steps every 25s -- and that is the point: the dial repaints 60
 * times per session instead of up to 300, and antd's ~0.3s stroke transition
 * would otherwise run almost back to back on a 5 minute break.
 */
export const RING_PROGRESS_STEPS = 60;

/**
 * The percentage the main dial is drawn at: `percent` snapped DOWN to the
 * nearest of `RING_PROGRESS_STEPS`.
 *
 * This is what `Timer` publishes as `state.percent`, so the circle, the mini
 * strip's 18 detents and anything else reading that value move on the same
 * grid -- the strip's 5.56% thresholds are crossed by a step, never between
 * two of them.
 */
export function ringProgress(percent: number): number {
    return snapToSteps(percent, RING_PROGRESS_STEPS) * 100;
}

/** The reminder a finished session plays, when it has one. */
export interface ReminderSound {
    /** Absolute path of the chosen file; `undefined` = the bundled chime. */
    path?: string;
    volume: number;
}

/** What `reminderSound` reads from the timer state (see `Setting`). */
export interface ReminderState {
    isFocusing: boolean;
    iBreak: number;
    workSoundPath?: string;
    workSoundEnabled: boolean;
    shortBreakSoundPath?: string;
    shortBreakSoundEnabled: boolean;
    longBreakSoundPath?: string;
    longBreakSoundEnabled: boolean;
    soundVolume: number;
}

/**
 * The sound that announces the session which just ended, or `undefined` when
 * that kind is switched off or the volume is zero.
 *
 * Callers take the answer once per session end: the second chime fires a
 * minute later, when the timer already describes the *next* session.
 *
 * `longBreakInterval` is passed in rather than imported: `LONG_BREAK_INTERVAL`
 * lives in `action.ts`, which imports this module.
 */
export function reminderSound(
    timer: ReminderState,
    longBreakInterval: number
): ReminderSound | undefined {
    const volume = timer.soundVolume;
    if (!(volume > 0)) {
        return undefined;
    }

    if (timer.isFocusing) {
        return timer.workSoundEnabled ? { path: timer.workSoundPath, volume } : undefined;
    }

    // Same rule as `getDuration` / `startTimer`: every fourth break is the long
    // one. `iBreak` has not been advanced yet when the session ends.
    if (isLongBreak(timer.iBreak, longBreakInterval)) {
        return timer.longBreakSoundEnabled ? { path: timer.longBreakSoundPath, volume } : undefined;
    }

    return timer.shortBreakSoundEnabled ? { path: timer.shortBreakSoundPath, volume } : undefined;
}

/**
 * What a "start the session I name" request must do to the current timer. The
 * callers are the two tray items (and the ending mask's own button), which name
 * the session they want in `wantsFocusing`.
 */
export type NamedSessionAction =
    /** That session already runs: nothing to do. */
    | 'nothing'
    /** The other one runs: refuse, a recording session is not thrown away. */
    | 'refuse'
    /** The named session is paused: pick it up where it stopped. */
    | 'resume'
    /** Nothing to resume: start the named session (the caller switches first
        when the mode differs, which discards a paused session of the other
        type -- exactly what Stop does). */
    | 'start';

/**
 * Decides the action above for the current state.
 *
 * `resume` and `start` are what a plain `!isRunning` fallback cannot tell apart:
 * with a *paused break* in the way, "Start Focusing" therefore used to resume
 * that break under a warning instead of starting the session the menu item
 * names.
 */
export function namedSessionAction(
    timer: SessionState,
    wantsFocusing: boolean
): NamedSessionAction {
    if (timer.isRunning) {
        return timer.isFocusing === wantsFocusing ? 'nothing' : 'refuse';
    }

    if (timer.isFocusing === wantsFocusing && hasSession(timer)) {
        return 'resume';
    }

    return 'start';
}

/** A session that can also be waiting for confirmation under the ending mask. */
interface EndingSessionState extends SessionState {
    /** The ending mask is up: a finished session awaits confirmation. */
    sessionEnding: boolean;
}

/** Every `longBreakInterval`th break is the long one; `iBreak` counts breaks. */
function isLongBreak(iBreak: number, longBreakInterval: number): boolean {
    return iBreak % longBreakInterval === 0;
}

/** The timer state the tray hover tooltip is built from. */
export interface TrayTooltipState extends EndingSessionState {
    /** Which break is on the clock: every `longBreakInterval`th is the long one. */
    iBreak: number;
}

/**
 * The tray icon's hover text, which is also its accessible name.
 *
 * Idle keeps the app name; a session names the mode (focus, short break or
 * long break), says when the clock is paused, and shows the remaining whole
 * minutes. The minute is the same one the countdown displays (rounded down),
 * so the tooltip and the number drawn on the icon never disagree; it changes
 * at most once a minute, keeping this at the icon repaint cadence instead of
 * one IPC message per tick. Under the ending mask it names what waits for
 * confirmation -- the fruit icon alone only says that something ended.
 *
 * A paused session that already has no time left reads as idle: that is the
 * confirmation window between dismissing the ending mask and the debounced
 * save, where keeping the old `targetTime`/`leftTime` would otherwise claim an
 * expired session is still "paused, less than 1 min left". A normal pause
 * always freezes a positive remainder.
 *
 * `longBreakInterval` is passed in rather than imported: `LONG_BREAK_INTERVAL`
 * lives in `action.ts`, which imports this module.
 */
export function trayTooltip(
    timer: TrayTooltipState,
    now: number,
    scale: number,
    longBreakInterval: number
): string {
    const longBreak = isLongBreak(timer.iBreak, longBreakInterval);

    if (timer.sessionEnding) {
        if (timer.isFocusing) {
            return t('timer.tooltip.focusEnded');
        }
        return longBreak ? t('timer.tooltip.longBreakEnded') : t('timer.tooltip.shortBreakEnded');
    }

    if (!hasSession(timer)) {
        return t('app.title');
    }

    const rawRemainingMs = sessionRemainingMs(timer, now);
    if (!timer.isRunning && rawRemainingMs <= 0) {
        return t('app.title');
    }

    const seconds = Math.max(0, countdownSeconds(rawRemainingMs, scale));
    const minutes = Math.floor(seconds / 60);
    const timeLeft =
        minutes > 0 ? t('timer.tooltip.timeLeft', minutes) : t('timer.tooltip.lessThanMinuteLeft');

    if (timer.isFocusing) {
        return timer.isRunning
            ? t('timer.tooltip.focusActive', timeLeft)
            : t('timer.tooltip.focusPaused', timeLeft);
    }

    if (longBreak) {
        return timer.isRunning
            ? t('timer.tooltip.longBreakActive', timeLeft)
            : t('timer.tooltip.longBreakPaused', timeLeft);
    }

    return timer.isRunning
        ? t('timer.tooltip.shortBreakActive', timeLeft)
        : t('timer.tooltip.shortBreakPaused', timeLeft);
}

/** The timer state a tray menu is built from. */
export interface TrayState extends EndingSessionState {
    /** Focus length in seconds; caps the minimum in `finishLabel`. */
    focusDuration: number;
    /** Duration the running session started with, when one exists. */
    sessionDuration?: number;
    /** Configured minimum finish duration in seconds (`Setting.minFinishDuration`). */
    minFinishDuration: number;
}

/** Identity of a tray entry; the owner maps it to the click handler. */
export type TrayActionKey = 'startFocusing' | 'startBreak' | 'pauseOrContinue' | 'finish' | 'stop';

export interface TrayMenuItem {
    key: TrayActionKey;
    label: string;
    /**
     * `false` renders the entry greyed out. A blocked action is greyed instead
     * of staying clickable with a toast: the tray menu is all the user sees
     * while the window is out of the way, so an entry that cannot do anything
     * must not look like it can -- and the entry that *can* solve the situation
     * (`Continue`, `Finish`, `Stop`) is right next to it.
     */
    enabled: boolean;
}

/**
 * The tray menu for the current state, in order.
 *
 * A session owns itself: while one exists (running, or paused with time left)
 * only its own entries are live -- `Pause`/`Continue`, `Finish` and `Stop` --
 * and the two Start entries are greyed, exactly like the Timer page, which
 * replaces its "Switch Mode" button with "Finish" at that point. Starting
 * something else stays possible the deliberate way: `Continue` it, `Finish` it,
 * or `Stop` it first.
 */
export function trayMenuItems(timer: TrayState): TrayMenuItem[] {
    // A session that is still worth acting on: running or paused, and not
    // already over. The ending mask keeps `targetTime` (see `onDone`), so
    // without this check a paused session would look alive under the mask.
    const liveSession = hasSession(timer) && !timer.sessionEnding;

    // Under the mask the tray is the only channel that can confirm the finished
    // session without restoring the window, so the Start entries stay live
    // there: they confirm it first and then start what they name (see
    // `Timer.confirmMaskAndStart`).
    const mayStart = !hasSession(timer) || timer.sessionEnding;

    // Naming the minimum is what replaces a disabled-looking entry: the native
    // Windows menu has no tooltip, so the reason has to live in the label. It
    // stays the same for the whole session (no per-tick rebuild) and the entry
    // remains clickable -- clicking too early is answered by the page's toast.
    // A running focus session keeps the duration it started with; a break's
    // snapshot is a break length, so only focus sessions may use it here.
    const focusDuration =
        timer.isFocusing && timer.sessionDuration != null
            ? timer.sessionDuration
            : timer.focusDuration;
    const finishMinutes = Math.round(
        effectiveMinFinishDuration(timer.minFinishDuration, focusDuration) / 60
    );

    return [
        { key: 'startFocusing', label: t('timer.tray.startFocusing'), enabled: mayStart },
        { key: 'startBreak', label: t('timer.tray.startBreak'), enabled: mayStart },
        {
            key: 'pauseOrContinue',
            label: timer.isRunning ? t('timer.tray.pause') : t('timer.tray.continue'),
            // Never under the mask: resuming a timer that already expired is
            // the ghost session the mask exists to prevent.
            enabled: liveSession,
        },
        {
            key: 'finish',
            label:
                finishMinutes > 0
                    ? t('timer.tray.finishWithMinimum', finishMinutes)
                    : t('timer.tray.finish'),
            enabled: liveSession,
        },
        {
            key: 'stop',
            // Also disabled under the mask: the record is already written down
            // and waiting, so a "Stop" that cannot throw it away would lie.
            enabled: liveSession,
            label: t('timer.tray.stop'),
        },
    ];
}
