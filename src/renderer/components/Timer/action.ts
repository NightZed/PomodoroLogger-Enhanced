import { createAction, createReducer } from '@reduxjs/toolkit';
import { Dispatch } from 'redux';
import { actions as kanbanActions } from '../Kanban/action';
import { normalizeBoardColorPalette, normalizeLabelColors } from '../Kanban/Card/labelPalette';
import { actions as historyActions } from '../History/action';
import { applyFinishedSession } from '../Kanban/finishedSession';
import { t } from '../../i18n';
import dbs from '../../dbs';
import { PomodoroRecord } from '../../monitor/type';
import { DEBUG_TIME_SCALE, scaleMs } from '../../../config';
import { AsyncDB } from '../../../utils/dbHelper';
import { createDefaultSettings, NULLABLE_SETTINGS } from './defaults';
import { normalizeThemeId, resolveStoredThemeIds, ThemeDefinition } from '../../theme/tokens';
import type { LanguagePreference } from '../../../shared/i18n';
import type { LogLevel } from '../../../shared/log';
import { isScreenshotAvailable } from '../../screenshotSupport';
import { reportDataFailure } from '../../errorReporting';

export const LONG_BREAK_INTERVAL = 4;
const settingDB = new AsyncDB(dbs.settingDB);

/**
 * Pending writes of the drag-driven settings, keyed by setting name.
 *
 * Every slider of the settings page dispatches on each change (folded to once
 * per frame by `useSliderChange`); persisting each one would still be dozens of
 * writes for a single drag, and the settings repository rewrites the whole
 * table on every update -- one commit and one fsync per pointer event. Writes
 * are debounced per key, so dragging one slider never cancels the pending write
 * of another one.
 */
const pendingSettingWrites: { [name: string]: ReturnType<typeof setTimeout> } = {};

/** Persists a slider-driven setting once the dragging has settled. */
function persistSettingWithDebounce(name: string, value: number): void {
    const pending = pendingSettingWrites[name];
    if (pending) {
        clearTimeout(pending);
    }

    pendingSettingWrites[name] = setTimeout(() => {
        delete pendingSettingWrites[name];
        settingDB.update({ name: 'setting' }, { $set: { [name]: value } }, { upsert: true });
    }, 300);
}

/**
 * Drops every debounced write without flushing it. Used by the settings reset,
 * where the pending value is about to be replaced by the factory one.
 */
function dropPendingSettingWrites(): void {
    for (const name of Object.keys(pendingSettingWrites)) {
        clearTimeout(pendingSettingWrites[name]);
        delete pendingSettingWrites[name];
    }
}

/**
 * Writes one of the three reminder-sound files, or removes the key when the
 * setting goes back to the bundled chime.
 *
 * Storing the absence rather than an empty string matters: `fetchSettings`
 * replays whatever is in the document, and an empty path would be treated as a
 * missing file instead of "use the default".
 */
function persistSoundPath(
    name: 'workSoundPath' | 'shortBreakSoundPath' | 'longBreakSoundPath',
    path?: string
): Promise<unknown> {
    return settingDB.update(
        { name: 'setting' },
        path ? { $set: { [name]: path } } : { $unset: { [name]: true } },
        { upsert: true }
    );
}

/**
 * The app's pages. The order, the title bar entries and the Ctrl+Tab rotation
 * all live in ONE list, `APP_TABS` (see `../appTabs.ts`) -- this type only names
 * the values the state can hold. It used to be a second list here, which a
 * removed dev-only page ('analyser') had left one entry longer than the bar:
 * Ctrl+Tab then walked into a page no pane rendered.
 */
export type tabType = 'timer' | 'kanban' | 'history' | 'setting';
export type DistractingRow = { app?: string; title?: string };
export interface Setting {
    autoUpdate: boolean;
    /**
     * Whether a found update downloads without waiting for the dialog's
     * Download button. Install is separate and always manual.
     */
    autoDownload: boolean;
    focusDuration: number;
    restDuration: number;
    longBreakDuration: number;
    /**
     * How long a focus session must have run before the Finish button accepts
     * it, in seconds. `0` allows finishing at any time. Breaks are never
     * gated. It used to be a hard coded 10 minutes (see `isFinishTooEarly` in
     * `sessionState.ts`) until the settings page grew this option.
     *
     * The settings page only offers up to the current `focusDuration`, but the
     * stored value may still exceed it (the focus duration was shortened
     * afterwards, or the settings came from elsewhere). What applies is
     * `effectiveMinFinishDuration` -- the smaller of the two -- and the stored
     * value is kept, so the intention is not lost.
     */
    minFinishDuration: number;
    monitorInterval: number;
    screenShotInterval?: number;
    /**
     * Reminder sounds, one per session kind. `undefined` means the bundled
     * `ding.mp3`; the switch beside each one is separate so turning a sound off
     * keeps the chosen file (and the settings page still shows it).
     *
     * The paths are absolute and point at the user's own file: nothing is
     * copied into the data directory, so a moved or deleted file makes the
     * reminder fall back to the bundled chime (see `renderer/sound.ts`).
     */
    workSoundPath?: string;
    workSoundEnabled: boolean;
    shortBreakSoundPath?: string;
    shortBreakSoundEnabled: boolean;
    longBreakSoundPath?: string;
    longBreakSoundEnabled: boolean;
    /** Playback volume of every reminder, 0..1. */
    soundVolume: number;
    /**
     * Whether finishing a session shows an OS notification. On by default, as
     * it has always behaved; only the switch is new.
     */
    desktopNotification: boolean;
    /**
     * When on, starting a focus session without a focusing board (or with an
     * empty "In Progress" list) asks for a confirmation first. Turned off from
     * the "Don't remind me again" check box or in the settings.
     */
    warnBeforeFocusStart: boolean;
    /**
     * When on, the Stop entry (page button, mini strip, tray menu) asks for a
     * confirmation before a live focus session is discarded. Breaks never ask:
     * stopping one loses no recorded time. Turned off from the "Don't remind
     * me again" check box or in the settings.
     */
    warnBeforeStop: boolean;
    /**
     * When on, a break that ends starts the next focus session by itself. The
     * ending mask is skipped, so there is nothing to click in the normal,
     * compact, mini or tray window. Off by default: it is a new behaviour, not
     * a preserved one.
     */
    autoStartWork: boolean;
    /**
     * When on, a focus session that ends starts the next break by itself.
     * Skipping the mask also means the record is confirmed without a card
     * pick, so it is credited to the board's first "In Progress" card --
     * exactly what the mask and the tray preset.
     */
    autoStartBreak: boolean;
    /**
     * When on, finishing a session brings the window back to the Timer page.
     * On by default, as it has always behaved. Turning it off leaves the user
     * where they are: the ending mask mounts in the app-level layer, so it is
     * visible on every page without a page switch -- and staying put is what
     * keeps an open board/card editor and a drag in progress intact.
     */
    returnToTimerOnSessionEnd: boolean;
    /**
     * When on, a session that ends while the window is in the tray brings the
     * window back -- the same thing the tray's "Open" entry does, so it returns
     * in the shape it was closed with (mini, compact or normal). Off by
     * default: a switch to the tray means the user moved on, and the confirming
     * tray icon plus the desktop notification already announce the end.
     */
    openWindowOnSessionEnd: boolean;
    startOnBoot: boolean;
    useHardwareAcceleration: boolean;
    /**
     * Shorten the page-unload grace to 30s once the window goes to the tray.
     * On by default: the tray is this app's long tail, and the pages left
     * behind it are the bulk of what the process holds. Coming back costs at
     * most a rebuild of the page that was on screen -- history re-runs its
     * aggregation, the other two re-read their rows.
     */
    unloadOnCloseToTray: boolean;
    compactAlwaysOnTop: boolean;
    /**
     * Opacity of the content layer: the title bar and the active page, text and
     * icons included. Dialogs and toasts belong to that layer as well (they are
     * mounted inside it, see `popupLayer.ts`), while the window background and
     * the wallpaper are separate settings below.
     */
    contentOpacity: number;
    /**
     * Opacity of the window background layer. Published to CSS as
     * `--pl-theme-bg-opacity`, the single channel it travels through.
     */
    themeBackgroundOpacity: number;
    wallpaperPath?: string;
    wallpaperDataUrl?: string;
    /** Opacity of the wallpaper image layer. */
    wallpaperOpacity: number;
    distractingList: DistractingRow[];
    /**
     * The fifteen slots of the kanban label palette, shared by every board.
     * The first ten hold the factory colours; the last five start empty and
     * hold a colour once the user fills them. A slot is identified by its
     * position, not by its colour: changing a slot never rewrites labels that
     * already store the old hex, and clearing a slot does not touch them.
     */
    labelColors: Array<string | null>;
    /**
     * Board-wide palette shared by every board's colour panel. Same fifteen
     * slots as `labelColors` but stored separately: editing a board colour
     * slot never touches the label palette and vice versa.
     */
    boardColorPalette: Array<string | null>;
    calendarBaseColor: string;
    /**
     * When on, hand-picked board colours are used by the time treemap and the
     * timeline; off falls back to the derived palette. Board surfaces are not
     * affected.
     */
    chartUsesBoardColors: boolean;
    /** Id of the selected theme while not following the system, see `theme/tokens.ts`. */
    themeId: string;
    /** Palette remembered for light mode (used by the three-state mode switch). */
    lightThemeId: string;
    /** Palette remembered for dark mode. */
    darkThemeId: string;
    /** When on, the theme follows the OS light/dark preference. */
    followSystemTheme: boolean;
    /** User defined themes. Not editable in the UI yet, kept for later use. */
    customThemes?: ThemeDefinition[];
    /**
     * UI language preference. `'system'` (the default) follows the OS and is
     * resolved at startup by the main process; anything else is an explicit
     * choice, persisted in the settings table.
     *
     * Use `resolveLanguage()` (renderer/i18n) instead of reading this directly:
     * `'system'` is not a language.
     */
    language: LanguagePreference;
    /**
     * Verbosity of the files in `<dataDir>/logs`. Applied to the main process
     * immediately through `window.api.setLogLevel`; the value read at startup
     * comes from the settings table, which this object persists.
     */
    logLevel: LogLevel;
}

export interface TimerManager {
    /**
     * Start a focus session. `boardId` identifies the board the caller
     * intends to use for this request. It is optional because the Timer page
     * can start a session using its current selection.
     *
     * The named session wins, so the caller does not have to worry about the
     * mode: a paused session of either type is discarded (the switch drops it,
     * exactly like `stop`), while a *running* rest session is stopped first. A
     * running focus session is left as it is.
     */
    start: (boardId?: string) => void;
    pause: () => void;
}

export interface TimerState extends Setting {
    timerManager?: TimerManager;
    chosenRecord?: PomodoroRecord;
    targetTime?: number;
    leftTime?: number;
    /**
     * Nominal seconds of the session currently on the clock, snapshotted by
     * `startTimer`. Changing a duration setting while a session is running
     * must not rewrite that session's record, progress or Finish guard; the
     * new value only applies from the next session.
     */
    sessionDuration?: number;
    isFocusing: boolean;
    isRunning: boolean;
    /**
     * Whether the ending mask is up, i.e. a finished session is waiting to be
     * confirmed. It lives here rather than in the Timer component because it
     * blocks app-wide navigation: while it is up the pages must not be
     * switched (see `AppTitleBar`), so the title bar and the global hotkeys
     * have to read it too.
     */
    sessionEnding: boolean;
    /**
     * Whether `fetchSettings` has replayed the stored row. The store starts on
     * the factory defaults, so anything that must not act on a user's saved
     * choice before it is read (the background update download) waits for this.
     */
    settingsLoaded: boolean;
    boardId?: string;
    iBreak: number; // i-th break session, if i can be divided by 4, start longer break
    minimize: boolean;
    /**
     * The second window mode (F11): the window is resized to fit the Timer page
     * only and its layout gets denser (shorter title bar, smaller progress ring,
     * hidden side bar). This flag and everything named after it (`setCompact`,
     * `compactWindow`, `COMPACT_TITLE_BAR_HEIGHT`, `returnToCompact`, ...) is
     * the ONE name for that mode. The user-facing wording follows it too
     * ("Compact window (F11)" on the Timer page, "紧凑模式" in the Chinese
     * README); "small window" / "small screen" are not names for it -- the
     * smaller F12 strip (`minimize`, "mini mode") would be one more candidate
     * for those words.
     */
    compact: boolean;
    /**
     * The user closed the window to the tray, as reported by the main process.
     * A plain minimize does NOT set this: the pages keep behaving as they do on
     * screen. Not a setting -- it is pushed while the app runs and never
     * persisted. See `WindowEventName.TrayChanged`.
     */
    inTray: boolean;

    currentTab: tabType;

    /** Changes when the database changed underneath the page (import/delete). */
    sessionReloadToken: number;
}

export const defaultState: TimerState = {
    ...createDefaultSettings(),
    // Absence is the default for these: see `NULLABLE_SETTINGS`.
    screenShotInterval: undefined,
    workSoundPath: undefined,
    shortBreakSoundPath: undefined,
    longBreakSoundPath: undefined,
    wallpaperPath: undefined,
    wallpaperDataUrl: undefined,
    customThemes: undefined,
    targetTime: undefined,
    sessionDuration: undefined,
    iBreak: 0,
    isRunning: false,
    isFocusing: true,
    sessionEnding: false,
    settingsLoaded: false,
    minimize: false,
    compact: false,
    inTray: false,
    currentTab: 'timer',
    sessionReloadToken: 0,
};

export const uiStateNames = [
    'focusDuration',
    'restDuration',
    'longBreakDuration',
    'minFinishDuration',
    'monitorInterval',
    'screenShotInterval',
    'warnBeforeFocusStart',
    'warnBeforeStop',
    'chosenRecord',
    'targetTime',
    'leftTime',
    'sessionDuration',
    'isFocusing',
    'isRunning',
    'sessionEnding',
    'boardId',
    'iBreak',
    'minimize',
    'compact',
    // Not a window setting the user edits, but the page has to re-render when
    // it flips: the "today's statistics" panel is closed on the way out, see
    // `Timer.componentDidUpdate`.
    'inTray',
    'language',
    'chartUsesBoardColors',
    // Not a UI setting, but the page has to re-render when it changes so
    // `componentDidUpdate` can re-read today's sessions.
    'sessionReloadToken',
];

// A session lives across start / pause / continue: pausing keeps `targetTime`
// so the very same session can be resumed. `stopTimer` is the only one that
// discards a session (and everything collected with it) -- what the "Stop"
// button, the tray entry and the mini window call.
export const startTimer = createAction('[Timer]START_TIMER');
export const pauseTimer = createAction('[Timer]PAUSE_TIMER');
export const continueTimer = createAction('[Timer]CONTINUE_TIMER');
export const stopTimer = createAction('[Timer]STOP_TIMER');
export const timerFinished = createAction('[Timer]TIMER_FINISHED');
export const setMinimize = createAction<boolean>('[Timer]SET_MINIMIZE');
/**
 * Raise or lower the ending mask: a finished session is waiting to be
 * confirmed. See `TimerState.sessionEnding` for why this is app-wide state.
 */
export const setSessionEnding = createAction<boolean>('[Timer]SET_SESSION_ENDING');
/** The stored settings row has been replayed into the store. */
export const setSettingsLoaded = createAction<boolean>('[Setting]SET_SETTINGS_LOADED');
export const setWallpaperDataUrl = createAction(
    '[Setting]SET_WALLPAPER_DATA_URL',
    (value?: string) => ({ payload: value })
);
export const setCompact = createAction<boolean>('[Timer]SET_COMPACT');
/** The window went off screen or came back, reported by the main process. */
export const setInTray = createAction<boolean>('[Timer]SET_IN_TRAY');
export const setCompactAlwaysOnTop = createAction<boolean>('[Timer]SET_COMPACT_ALWAYS_ON_TOP');
export const setContentOpacity = createAction<number>('[Setting]SET_CONTENT_OPACITY');
export const setThemeBackgroundOpacity = createAction<number>(
    '[Setting]SET_THEME_BACKGROUND_OPACITY'
);
export const setWallpaperPath = createAction('[Setting]SET_WALLPAPER_PATH', (value?: string) => ({
    payload: value,
}));
export const setWallpaperOpacity = createAction<number>('[Setting]SET_WALLPAPER_OPACITY');
export const setAutoUpdate = createAction<boolean>('[Timer]SET_AUTO_UPDATE');
export const setAutoDownload = createAction<boolean>('[Timer]SET_AUTO_DOWNLOAD');
export const setTimerManager = createAction(
    '[Timer]StartOrResumeTimer',
    (manager?: TimerManager) => ({ payload: { manager } })
);
export const setChosenRecord = createAction(
    '[Timer]SET_CHOSEN_RECORD',
    (record?: PomodoroRecord) => ({ payload: { record } })
);
export const setDistractingList = createAction<DistractingRow[]>('[Setting]SET_DISTRACTING_LIST');
export const setLabelColors = createAction<Array<string | null>>('[Setting]SET_LABEL_COLORS');
export const setBoardColorPalette = createAction<Array<string | null>>(
    '[Setting]SET_BOARD_COLOR_PALETTE'
);
export const extendCurrentSession = createAction<number>('[Timer]EXTEND_CURRENT_SESSION');
export const setLongBreakDuration = createAction(
    '[Timer]SET_LONG_BREAK',
    (longBreakDuration: number) => ({ payload: { longBreakDuration } })
);
export const setMinFinishDuration = createAction<number>('[Timer]SET_MIN_FINISH_DURATION');
export const setStartOnBoot = createAction<boolean>('[Timer]SWITCH_START_ON_BOOT');
export const setUseHardwareAcceleration = createAction<boolean>(
    '[Timer]SWITCH_SET_USE_HARDWARE_ACCELERATION'
);
export const setUnloadOnCloseToTray = createAction<boolean>(
    '[Timer]SWITCH_UNLOAD_ON_CLOSE_TO_TRAY'
);
export const setFocusDuration = createAction<number>('[Timer]SET_FOCUS_DURATION');
export const setRestDuration = createAction<number>('[Timer]SET_REST_DURATION');
export const setBoardId = createAction('[Timer]SET_BOARD_ID', (boardId?: string) => ({
    payload: { boardId },
}));
export const setMonitorInterval = createAction<number>('[Timer]SET_MONITOR_INTERVAL');
/**
 * Bumped after an import or a full delete, so the Timer reloads the sessions
 * it shows from the database. The page stays mounted across tab switches, so
 * its `pomodorosToday` list would otherwise keep the pre-operation snapshot.
 */
export const bumpSessionReloadToken = createAction('[Timer]BUMP_SESSION_RELOAD_TOKEN');
export const setScreenShotInterval = createAction(
    '[Timer]SET_SCREEN_SHOT_INTERVAL',
    (interval?: number) => ({ payload: interval })
);
/** `undefined` restores the bundled chime, see `Setting.workSoundPath`. */
export const setWorkSoundPath = createAction('[Setting]SET_WORK_SOUND_PATH', (value?: string) => ({
    payload: value,
}));
export const setShortBreakSoundPath = createAction(
    '[Setting]SET_SHORT_BREAK_SOUND_PATH',
    (value?: string) => ({ payload: value })
);
export const setLongBreakSoundPath = createAction(
    '[Setting]SET_LONG_BREAK_SOUND_PATH',
    (value?: string) => ({ payload: value })
);
export const setWorkSoundEnabled = createAction<boolean>('[Setting]SET_WORK_SOUND_ENABLED');
export const setShortBreakSoundEnabled = createAction<boolean>(
    '[Setting]SET_SHORT_BREAK_SOUND_ENABLED'
);
export const setLongBreakSoundEnabled = createAction<boolean>(
    '[Setting]SET_LONG_BREAK_SOUND_ENABLED'
);
export const setSoundVolume = createAction<number>('[Setting]SET_SOUND_VOLUME');
export const setDesktopNotification = createAction<boolean>('[Setting]SET_DESKTOP_NOTIFICATION');
export const setWarnBeforeFocusStart = createAction<boolean>('[Timer]SET_WARN_BEFORE_FOCUS_START');
export const setWarnBeforeStop = createAction<boolean>('[Timer]SET_WARN_BEFORE_STOP');
export const setAutoStartWork = createAction<boolean>('[Timer]SET_AUTO_START_WORK');
export const setAutoStartBreak = createAction<boolean>('[Timer]SET_AUTO_START_BREAK');
export const setReturnToTimerOnSessionEnd = createAction<boolean>(
    '[Setting]SET_RETURN_TO_TIMER_ON_SESSION_END'
);
export const setOpenWindowOnSessionEnd = createAction<boolean>(
    '[Setting]SET_OPEN_WINDOW_ON_SESSION_END'
);
export const setCalendarBaseColor = createAction<string>('[Timer]SET_CALENDAR_BASE_COLOR');
export const setChartUsesBoardColors = createAction<boolean>(
    '[Setting]SET_CHART_USES_BOARD_COLORS'
);
export const switchFocusRestMode = createAction('[Timer]SWITCH_FOCUS_MODE');
export const setThemeId = createAction<string>('[Setting]SET_THEME_ID');
export const setLightThemeId = createAction<string>('[Setting]SET_LIGHT_THEME_ID');
export const setDarkThemeId = createAction<string>('[Setting]SET_DARK_THEME_ID');
export const setFollowSystemTheme = createAction<boolean>('[Setting]SET_FOLLOW_SYSTEM_THEME');
export const setCustomThemes = createAction<ThemeDefinition[]>('[Setting]SET_CUSTOM_THEMES');
export const setLanguage = createAction<LanguagePreference>('[Setting]SET_LANGUAGE');
export const setLogLevel = createAction<LogLevel>('[Setting]SET_LOG_LEVEL');
/**
 * Puts every persisted setting back to `createDefaultSettings()`. Dispatched
 * once by `resetSettings`, which does the write first: the reducer stays free of
 * side effects, and the page sees a single state change instead of thirty.
 */
export const resetSettingsToDefaults = createAction('[Setting]RESET_TO_DEFAULTS');
export const changeAppTab = createAction<tabType>('[App]CHANGE_APP_TAB');

export const actions = {
    pauseTimer,
    continueTimer,
    stopTimer,
    startTimer,
    setBoardId,
    changeAppTab,
    extendCurrentSession,
    setChosenRecord,
    setSessionEnding,
    setTimerManager,
    switchFocusRestMode,
    fetchSettings: () => async (dispatch: Dispatch) => {
        const settings: Partial<Setting> = await settingDB.findOne({ name: 'setting' });
        // Set before the early return: a fresh install has no row, and the
        // factory defaults are then the user's values too.
        dispatch(setSettingsLoaded(true));
        if (settings == null) {
            return;
        }

        // A packaged build does not offer screenshot capture (see
        // `screenshotSupport.ts`). Dropping the stored value here is what
        // actually stops the capture: the setting is only ever read through
        // this action, so hiding the toggle alone would leave an upgraded
        // install capturing every five minutes with no way to turn it off.
        if (!isScreenshotAvailable(window.api?.isPackaged)) {
            delete settings.screenShotInterval;
        }

        const settingKeywords: [string, any][] = [
            ['focusDuration', setFocusDuration],
            ['restDuration', setRestDuration],
            ['monitorInterval', setMonitorInterval],
            ['screenShotInterval', setScreenShotInterval],
            ['workSoundPath', setWorkSoundPath],
            ['workSoundEnabled', setWorkSoundEnabled],
            ['shortBreakSoundPath', setShortBreakSoundPath],
            ['shortBreakSoundEnabled', setShortBreakSoundEnabled],
            ['longBreakSoundPath', setLongBreakSoundPath],
            ['longBreakSoundEnabled', setLongBreakSoundEnabled],
            ['soundVolume', setSoundVolume],
            ['desktopNotification', setDesktopNotification],
            ['warnBeforeFocusStart', setWarnBeforeFocusStart],
            ['warnBeforeStop', setWarnBeforeStop],
            ['autoStartWork', setAutoStartWork],
            ['autoStartBreak', setAutoStartBreak],
            ['returnToTimerOnSessionEnd', setReturnToTimerOnSessionEnd],
            ['openWindowOnSessionEnd', setOpenWindowOnSessionEnd],
            ['startOnBoot', setStartOnBoot],
            ['useHardwareAcceleration', setUseHardwareAcceleration],
            ['unloadOnCloseToTray', setUnloadOnCloseToTray],
            ['compactAlwaysOnTop', setCompactAlwaysOnTop],
            ['contentOpacity', setContentOpacity],
            ['themeBackgroundOpacity', setThemeBackgroundOpacity],
            ['wallpaperPath', setWallpaperPath],
            ['wallpaperOpacity', setWallpaperOpacity],
            ['longBreakDuration', setLongBreakDuration],
            ['minFinishDuration', setMinFinishDuration],
            ['distractingList', setDistractingList],
            // Older installs have no `labelColors` row; the missing key keeps
            // `defaultState`'s factory array instead of resetting the palette
            // on every launch. Stored values are normalized on the way in.
            ['labelColors', (value: unknown) => setLabelColors(normalizeLabelColors(value))],
            [
                'boardColorPalette',
                (value: unknown) => setBoardColorPalette(normalizeBoardColorPalette(value)),
            ],
            ['autoUpdate', setAutoUpdate],
            ['autoDownload', setAutoDownload],
            ['calendarBaseColor', setCalendarBaseColor],
            ['chartUsesBoardColors', setChartUsesBoardColors],
            ['themeId', setThemeId],
            ['lightThemeId', setLightThemeId],
            ['darkThemeId', setDarkThemeId],
            ['followSystemTheme', setFollowSystemTheme],
            ['customThemes', setCustomThemes],
            ['language', setLanguage],
            ['logLevel', setLogLevel],
        ];
        for (const key of settingKeywords) {
            if (key[0] in settings) {
                // @ts-ignore
                const action = key[1](settings[key[0]]);
                dispatch(action);
            }
        }
        // Upgrade rows written before light/dark preferences were saved
        // separately: the old `themeId` seeds the palette of its own base.
        if (!('lightThemeId' in settings) || !('darkThemeId' in settings)) {
            const ids = resolveStoredThemeIds(settings);
            if (!('lightThemeId' in settings)) {
                dispatch(setLightThemeId(ids.lightThemeId));
            }
            if (!('darkThemeId' in settings)) {
                dispatch(setDarkThemeId(ids.darkThemeId));
            }
        }
        if (settings.wallpaperPath) {
            dispatch(
                setWallpaperDataUrl(
                    settings.wallpaperPath.startsWith('data:')
                        ? settings.wallpaperPath
                        : `wallpaper://local?path=${encodeURIComponent(settings.wallpaperPath)}`
                )
            );
        }
    },
    setAutoUpdate: (value: boolean) => async (dispatch: Dispatch) => {
        dispatch(setAutoUpdate(value));
        await settingDB.update(
            { name: 'setting' },
            { $set: { autoUpdate: value } },
            { upsert: true }
        );
    },
    setAutoDownload: (value: boolean) => async (dispatch: Dispatch) => {
        dispatch(setAutoDownload(value));
        await settingDB.update(
            { name: 'setting' },
            { $set: { autoDownload: value } },
            { upsert: true }
        );
    },
    /**
     * The four durations and the three opacities are slider settings: the value
     * is held in the store immediately (the page and the timer read it from
     * there) while the write waits for the drag to settle, exactly like the
     * opacities below. Everything else is a one-shot change and is written
     * straight away.
     */
    setFocusDuration: (focusDuration: number) => (dispatch: Dispatch) => {
        dispatch(setFocusDuration(focusDuration));
        persistSettingWithDebounce('focusDuration', focusDuration);
    },
    setMinimize: (mini: boolean) => async (dispatch: Dispatch) => {
        dispatch(setMinimize(mini));
        window.api.minimizeWindow(mini);
    },
    setCompact: (compact: boolean) => async (dispatch: Dispatch, getState: any) => {
        dispatch(setCompact(compact));
        window.api.compactWindow(compact, getState().timer.compactAlwaysOnTop);
    },
    /**
     * Pushed by the main process, so there is nothing to write back: the value
     * describes the window, not a preference. `Application` is the only caller.
     */
    setInTray: (inTray: boolean) => (dispatch: Dispatch) => {
        dispatch(setInTray(inTray));
    },
    setCompactAlwaysOnTop: (value: boolean) => async (dispatch: Dispatch, getState: any) => {
        dispatch(setCompactAlwaysOnTop(value));
        await settingDB.update(
            { name: 'setting' },
            { $set: { compactAlwaysOnTop: value } },
            { upsert: true }
        );
        if (getState().timer.compact) {
            window.api.compactWindow(true, value);
        }
    },
    setContentOpacity: (value: number) => (dispatch: Dispatch) => {
        dispatch(setContentOpacity(value));
        persistSettingWithDebounce('contentOpacity', value);
    },
    setThemeBackgroundOpacity: (value: number) => (dispatch: Dispatch) => {
        dispatch(setThemeBackgroundOpacity(value));
        persistSettingWithDebounce('themeBackgroundOpacity', value);
    },
    setWallpaperPath: (value?: string) => async (dispatch: Dispatch) => {
        dispatch(setWallpaperPath(value));
        dispatch(setWallpaperDataUrl(undefined));
        await settingDB.update(
            { name: 'setting' },
            value ? { $set: { wallpaperPath: value } } : { $unset: { wallpaperPath: true } },
            { upsert: true }
        );
        if (value) {
            dispatch(
                setWallpaperDataUrl(
                    value.startsWith('data:')
                        ? value
                        : `wallpaper://local?path=${encodeURIComponent(value)}`
                )
            );
        }
    },
    setWallpaperOpacity: (value: number) => (dispatch: Dispatch) => {
        dispatch(setWallpaperOpacity(value));
        persistSettingWithDebounce('wallpaperOpacity', value);
    },
    setDistractingList: (distractingList: DistractingRow[]) => async (dispatch: Dispatch) => {
        dispatch(setDistractingList(distractingList));
        await settingDB.update(
            { name: 'setting' },
            { $set: { distractingList } },
            { upsert: true }
        );
    },
    /**
     * A palette change is a single click, not a drag: no debounce. Both the
     * store and the settings row receive the normalized array, so a value read
     * back after a restart is the same one the components rendered.
     */
    setLabelColors: (labelColors: Array<string | null>) => async (dispatch: Dispatch) => {
        const next = normalizeLabelColors(labelColors);
        dispatch(setLabelColors(next));
        await settingDB.update(
            { name: 'setting' },
            { $set: { labelColors: next } },
            { upsert: true }
        );
    },
    setBoardColorPalette:
        (boardColorPalette: Array<string | null>) => async (dispatch: Dispatch) => {
            const next = normalizeBoardColorPalette(boardColorPalette);
            dispatch(setBoardColorPalette(next));
            await settingDB.update(
                { name: 'setting' },
                { $set: { boardColorPalette: next } },
                { upsert: true }
            );
        },
    setRestDuration: (restDuration: number) => (dispatch: Dispatch) => {
        dispatch(setRestDuration(restDuration));
        persistSettingWithDebounce('restDuration', restDuration);
    },
    setLongBreakDuration: (longBreakDuration: number) => (dispatch: Dispatch) => {
        dispatch(setLongBreakDuration(longBreakDuration));
        persistSettingWithDebounce('longBreakDuration', longBreakDuration);
    },
    setMinFinishDuration: (minFinishDuration: number) => (dispatch: Dispatch) => {
        dispatch(setMinFinishDuration(minFinishDuration));
        persistSettingWithDebounce('minFinishDuration', minFinishDuration);
    },
    setStartOnBoot: (check: boolean) => async (dispatch: Dispatch) => {
        dispatch(setStartOnBoot(check));
        await settingDB.update(
            { name: 'setting' },
            { $set: { startOnBoot: check } },
            { upsert: true }
        );
    },
    setUseHardwareAcceleration: (check: boolean) => async (dispatch: Dispatch) => {
        dispatch(setUseHardwareAcceleration(check));
        await settingDB.update(
            { name: 'setting' },
            { $set: { useHardwareAcceleration: check } },
            { upsert: true }
        );
    },
    setUnloadOnCloseToTray: (check: boolean) => async (dispatch: Dispatch) => {
        dispatch(setUnloadOnCloseToTray(check));
        await settingDB.update(
            { name: 'setting' },
            { $set: { unloadOnCloseToTray: check } },
            { upsert: true }
        );
    },
    setMonitorInterval: (monitorInterval: number) => async (dispatch: Dispatch) => {
        dispatch(setMonitorInterval(monitorInterval));
        await settingDB.update(
            { name: 'setting' },
            { $set: { monitorInterval } },
            { upsert: true }
        );
    },
    setScreenShotInterval: (screenShotInterval?: number) => async (dispatch: Dispatch) => {
        dispatch(setScreenShotInterval(screenShotInterval));
        await settingDB.update(
            { name: 'setting' },
            { $set: { screenShotInterval } },
            { upsert: true }
        );
    },
    setWarnBeforeFocusStart: (warnBeforeFocusStart: boolean) => async (dispatch: Dispatch) => {
        dispatch(setWarnBeforeFocusStart(warnBeforeFocusStart));
        await settingDB.update(
            { name: 'setting' },
            { $set: { warnBeforeFocusStart } },
            { upsert: true }
        );
    },
    setWarnBeforeStop: (warnBeforeStop: boolean) => async (dispatch: Dispatch) => {
        dispatch(setWarnBeforeStop(warnBeforeStop));
        await settingDB.update({ name: 'setting' }, { $set: { warnBeforeStop } }, { upsert: true });
    },
    setAutoStartWork: (autoStartWork: boolean) => async (dispatch: Dispatch) => {
        dispatch(setAutoStartWork(autoStartWork));
        await settingDB.update({ name: 'setting' }, { $set: { autoStartWork } }, { upsert: true });
    },
    setAutoStartBreak: (autoStartBreak: boolean) => async (dispatch: Dispatch) => {
        dispatch(setAutoStartBreak(autoStartBreak));
        await settingDB.update({ name: 'setting' }, { $set: { autoStartBreak } }, { upsert: true });
    },
    setReturnToTimerOnSessionEnd:
        (returnToTimerOnSessionEnd: boolean) => async (dispatch: Dispatch) => {
            dispatch(setReturnToTimerOnSessionEnd(returnToTimerOnSessionEnd));
            await settingDB.update(
                { name: 'setting' },
                { $set: { returnToTimerOnSessionEnd } },
                { upsert: true }
            );
        },
    setOpenWindowOnSessionEnd: (openWindowOnSessionEnd: boolean) => async (dispatch: Dispatch) => {
        dispatch(setOpenWindowOnSessionEnd(openWindowOnSessionEnd));
        await settingDB.update(
            { name: 'setting' },
            { $set: { openWindowOnSessionEnd } },
            { upsert: true }
        );
    },
    /**
     * Reminder sounds. The file is written as given -- the app never copies it
     * -- and an empty value unsets the key, so "no custom file" is absence
     * rather than a stored `undefined`.
     */
    setWorkSoundPath: (path?: string) => async (dispatch: Dispatch) => {
        dispatch(setWorkSoundPath(path));
        await persistSoundPath('workSoundPath', path);
    },
    setShortBreakSoundPath: (path?: string) => async (dispatch: Dispatch) => {
        dispatch(setShortBreakSoundPath(path));
        await persistSoundPath('shortBreakSoundPath', path);
    },
    setLongBreakSoundPath: (path?: string) => async (dispatch: Dispatch) => {
        dispatch(setLongBreakSoundPath(path));
        await persistSoundPath('longBreakSoundPath', path);
    },
    setWorkSoundEnabled: (enabled: boolean) => async (dispatch: Dispatch) => {
        dispatch(setWorkSoundEnabled(enabled));
        await settingDB.update(
            { name: 'setting' },
            { $set: { workSoundEnabled: enabled } },
            { upsert: true }
        );
    },
    setShortBreakSoundEnabled: (enabled: boolean) => async (dispatch: Dispatch) => {
        dispatch(setShortBreakSoundEnabled(enabled));
        await settingDB.update(
            { name: 'setting' },
            { $set: { shortBreakSoundEnabled: enabled } },
            { upsert: true }
        );
    },
    setLongBreakSoundEnabled: (enabled: boolean) => async (dispatch: Dispatch) => {
        dispatch(setLongBreakSoundEnabled(enabled));
        await settingDB.update(
            { name: 'setting' },
            { $set: { longBreakSoundEnabled: enabled } },
            { upsert: true }
        );
    },
    setSoundVolume: (soundVolume: number) => (dispatch: Dispatch) => {
        dispatch(setSoundVolume(soundVolume));
        persistSettingWithDebounce('soundVolume', soundVolume);
    },
    setDesktopNotification: (desktopNotification: boolean) => async (dispatch: Dispatch) => {
        dispatch(setDesktopNotification(desktopNotification));
        await settingDB.update(
            { name: 'setting' },
            { $set: { desktopNotification } },
            { upsert: true }
        );
    },
    setCalendarBaseColor: (calendarBaseColor: string) => async (dispatch: Dispatch) => {
        dispatch(setCalendarBaseColor(calendarBaseColor));
        await settingDB.update(
            { name: 'setting' },
            { $set: { calendarBaseColor } },
            { upsert: true }
        );
    },
    setChartUsesBoardColors: (chartUsesBoardColors: boolean) => async (dispatch: Dispatch) => {
        dispatch(setChartUsesBoardColors(chartUsesBoardColors));
        await settingDB.update(
            { name: 'setting' },
            { $set: { chartUsesBoardColors } },
            { upsert: true }
        );
    },
    setThemeId: (themeId: string) => async (dispatch: Dispatch) => {
        const normalized = normalizeThemeId(themeId);
        dispatch(setThemeId(normalized));
        await settingDB.update(
            { name: 'setting' },
            { $set: { themeId: normalized } },
            { upsert: true }
        );
    },
    setLightThemeId: (themeId: string) => async (dispatch: Dispatch) => {
        const normalized = normalizeThemeId(themeId);
        dispatch(setLightThemeId(normalized));
        await settingDB.update(
            { name: 'setting' },
            { $set: { lightThemeId: normalized } },
            { upsert: true }
        );
    },
    setDarkThemeId: (themeId: string) => async (dispatch: Dispatch) => {
        const normalized = normalizeThemeId(themeId);
        dispatch(setDarkThemeId(normalized));
        await settingDB.update(
            { name: 'setting' },
            { $set: { darkThemeId: normalized } },
            { upsert: true }
        );
    },
    setFollowSystemTheme: (follow: boolean) => async (dispatch: Dispatch) => {
        dispatch(setFollowSystemTheme(follow));
        await settingDB.update(
            { name: 'setting' },
            { $set: { followSystemTheme: follow } },
            { upsert: true }
        );
    },
    setCustomThemes: (customThemes: ThemeDefinition[]) => async (dispatch: Dispatch) => {
        dispatch(setCustomThemes(customThemes));
        await settingDB.update({ name: 'setting' }, { $set: { customThemes } }, { upsert: true });
    },
    setLanguage: (language: LanguagePreference) => async (dispatch: Dispatch) => {
        dispatch(setLanguage(language));
        await settingDB.update({ name: 'setting' }, { $set: { language } }, { upsert: true });
    },
    /**
     * Applies immediately: the main process owns the log files, so the change
     * is sent over IPC rather than waiting for a restart (the startup read of
     * the settings table only provides the initial value).
     */
    setLogLevel: (level: LogLevel) => async (dispatch: Dispatch) => {
        dispatch(setLogLevel(level));
        await settingDB.update(
            { name: 'setting' },
            { $set: { logLevel: level } },
            { upsert: true }
        );
        window.api.setLogLevel(level);
    },
    /**
     * Puts every setting back to `createDefaultSettings()`.
     *
     * One update instead of replaying thirty setters: the settings table is
     * rewritten as a whole document on every write, so the setters would mean
     * thirty fsyncs and a failure halfway through would leave a mix of old and
     * new values. The settings that also live in the main process (log level,
     * login item, the compact window's height) are mirrored afterwards.
     *
     * Sessions and boards are not settings and are left alone.
     */
    resetSettings: () => async (dispatch: Dispatch, getState: any) => {
        // A debounced slider write would land right after the reset and put the
        // old value back.
        dropPendingSettingWrites();

        const values = createDefaultSettings();
        const unset: { [key: string]: true } = {};
        for (const key of NULLABLE_SETTINGS) {
            unset[key] = true;
        }

        await settingDB.update(
            { name: 'setting' },
            { $set: { ...values }, $unset: unset },
            { upsert: true }
        );
        dispatch(resetSettingsToDefaults());

        window.api.setLogLevel(values.logLevel);
        window.api.openAtLogin(values.startOnBoot);
        if (getState().timer.compact) {
            window.api.compactWindow(true, values.compactAlwaysOnTop);
        }
    },
    /**
     * `cardId` is the single card this session is credited to. A session
     * belongs to at most one card (see the ending mask): the list it ran in
     * used to have every one of its cards incremented, which multiplied the
     * card totals by the number of cards in the focused list.
     *
     * The write is one main-process transaction (session, board, card). A
     * failure must not credit anything: the old code swallowed the insert's
     * rejection and pushed the id into the board and the card anyway, which is
     * how a card ended up naming a session that did not exist.
     */
    timerFinished:
        (sessionData?: PomodoroRecord, cardId?: string) => async (dispatch: Dispatch) => {
            dispatch(timerFinished());
            dispatch(historyActions.setExpiringKey(new Date().toString()));
            if (sessionData === undefined) {
                return;
            }

            try {
                const result = await window.api.recordFinishedSession({
                    session: sessionData,
                    cardId,
                });
                dispatch(applyFinishedSession(result));
            } catch (error) {
                // The timer still advances -- the focus time was really spent
                // -- but the session is not in the history and nothing was
                // credited. Leave a line in data.log and a persistent notice:
                // a toast is gone before a user who is in the mini strip (or
                // away from the machine) ever sees it, and this record cannot
                // be recovered afterwards.
                //
                // A non-string card id is the bug class this report exists for
                // (a DOM event once arrived as the card id): keep both the id
                // and its runtime type.
                const reportedCardId: unknown = cardId;
                reportDataFailure(
                    'timer.finished-session',
                    error,
                    {
                        _id: sessionData._id,
                        boardId: sessionData.boardId,
                        cardId: typeof reportedCardId === 'string' ? reportedCardId : 'none',
                        cardIdType: typeof reportedCardId,
                        spentTimeInHour: sessionData.spentTimeInHour,
                    },
                    { notify: true, description: t('timer.saveFailed') }
                );
                console.error('[timer] finished session was not saved', error);
            }
        },
    switchToKanban: (kanbanId: string) => (dispatch: Dispatch) => {
        dispatch(actions.changeAppTab('kanban'));
        kanbanActions.setChosenBoardId(kanbanId)(dispatch);
    },
};

export type TimerActionTypes = { [key in keyof typeof actions]: (typeof actions)[key] };
export const reducer = createReducer<TimerState>(defaultState, (builder) => {
    builder
        .addCase(startTimer, (state: TimerState) => {
            const duration: number = state.isFocusing
                ? state.focusDuration
                : state.iBreak % LONG_BREAK_INTERVAL === 0
                  ? state.longBreakDuration
                  : state.restDuration;
            const now = new Date().getTime();
            // `scaleMs` is the identity in production and divides by
            // DEBUG_TIME_SCALE elsewhere -- the very branch this used to spell out
            // inline; see the time scale contract in `config.ts`.
            return {
                ...state,
                isRunning: true,
                targetTime: now + scaleMs(duration * 1000),
                sessionDuration: duration,
            };
        })
        .addCase(pauseTimer, (state) => ({
            ...state,
            isRunning: false,
            leftTime: state.targetTime ? state.targetTime - new Date().getTime() : undefined,
        }))
        .addCase(continueTimer, (state) => ({
            ...state,
            isRunning: true,
            targetTime: state.leftTime ? new Date().getTime() + state.leftTime : state.targetTime,
        }))
        .addCase(stopTimer, (state) => ({
            ...state,
            leftTime: undefined,
            sessionDuration: undefined,
            isRunning: false,
            targetTime: undefined,
        }))
        .addCase(timerFinished, (state: TimerState) => {
            return {
                ...state,
                isRunning: false,
                targetTime: undefined,
                sessionDuration: undefined,
                isFocusing: !state.isFocusing,
                iBreak: state.iBreak + (state.isFocusing ? 1 : 0),
                leftTime: undefined,
            };
        })
        .addCase(setFocusDuration, (state, { payload }) =>
            // Project: persistence
            ({ ...state, focusDuration: payload })
        )
        .addCase(setRestDuration, (state, { payload }) =>
            // Project: persistence
            ({ ...state, restDuration: payload })
        )
        .addCase(setLogLevel, (state, { payload }) => ({
            ...state,
            logLevel: payload,
        }))
        .addCase(setAutoUpdate, (state, { payload }) => ({
            ...state,
            autoUpdate: payload,
        }))
        .addCase(setAutoDownload, (state, { payload }) => ({
            ...state,
            autoDownload: payload,
        }))
        .addCase(setSettingsLoaded, (state, { payload }) => ({
            ...state,
            settingsLoaded: payload,
        }))
        .addCase(setMonitorInterval, (state, { payload }) => ({
            ...state,
            monitorInterval: payload,
        }))
        .addCase(bumpSessionReloadToken, (state) => ({
            ...state,
            sessionReloadToken: state.sessionReloadToken + 1,
        }))
        .addCase(setScreenShotInterval, (state, { payload }) => ({
            ...state,
            screenShotInterval:
                payload == null
                    ? payload
                    : process.env.NODE_ENV !== 'development'
                      ? payload
                      : payload / DEBUG_TIME_SCALE,
        }))
        .addCase(setCalendarBaseColor, (state, { payload }) => ({
            ...state,
            calendarBaseColor: payload,
        }))
        .addCase(setChartUsesBoardColors, (state, { payload }) => ({
            ...state,
            chartUsesBoardColors: payload,
        }))
        .addCase(setThemeId, (state, { payload }) => ({
            ...state,
            themeId: normalizeThemeId(payload),
        }))
        .addCase(setLightThemeId, (state, { payload }) => ({
            ...state,
            lightThemeId: normalizeThemeId(payload),
        }))
        .addCase(setDarkThemeId, (state, { payload }) => ({
            ...state,
            darkThemeId: normalizeThemeId(payload),
        }))
        .addCase(setFollowSystemTheme, (state, { payload }) => ({
            ...state,
            followSystemTheme: payload,
        }))
        .addCase(setCustomThemes, (state, { payload }) => ({ ...state, customThemes: payload }))
        .addCase(setLanguage, (state, { payload }) => ({ ...state, language: payload }))
        .addCase(switchFocusRestMode, (state) => ({
            ...state,
            isFocusing: !state.isFocusing,
            leftTime: undefined,
            sessionDuration: undefined,
            targetTime: undefined,
            isRunning: false,
        }))
        .addCase(setBoardId, (state, { payload: { boardId } }) => ({ ...state, boardId }))
        .addCase(changeAppTab, (state, { payload }) => ({ ...state, currentTab: payload }))
        .addCase(setStartOnBoot, (state, { payload }) => ({
            ...state,
            startOnBoot: payload,
        }))
        .addCase(setWorkSoundPath, (state, { payload }) => ({
            ...state,
            workSoundPath: payload,
        }))
        .addCase(setShortBreakSoundPath, (state, { payload }) => ({
            ...state,
            shortBreakSoundPath: payload,
        }))
        .addCase(setLongBreakSoundPath, (state, { payload }) => ({
            ...state,
            longBreakSoundPath: payload,
        }))
        .addCase(setWorkSoundEnabled, (state, { payload }) => ({
            ...state,
            workSoundEnabled: payload,
        }))
        .addCase(setShortBreakSoundEnabled, (state, { payload }) => ({
            ...state,
            shortBreakSoundEnabled: payload,
        }))
        .addCase(setLongBreakSoundEnabled, (state, { payload }) => ({
            ...state,
            longBreakSoundEnabled: payload,
        }))
        .addCase(setSoundVolume, (state, { payload }) => ({
            ...state,
            soundVolume: payload,
        }))
        .addCase(setDesktopNotification, (state, { payload }) => ({
            ...state,
            desktopNotification: payload,
        }))
        .addCase(setWarnBeforeFocusStart, (state, { payload }) => ({
            ...state,
            warnBeforeFocusStart: payload,
        }))
        .addCase(setWarnBeforeStop, (state, { payload }) => ({
            ...state,
            warnBeforeStop: payload,
        }))
        .addCase(setAutoStartWork, (state, { payload }) => ({
            ...state,
            autoStartWork: payload,
        }))
        .addCase(setAutoStartBreak, (state, { payload }) => ({
            ...state,
            autoStartBreak: payload,
        }))
        .addCase(setReturnToTimerOnSessionEnd, (state, { payload }) => ({
            ...state,
            returnToTimerOnSessionEnd: payload,
        }))
        .addCase(setOpenWindowOnSessionEnd, (state, { payload }) => ({
            ...state,
            openWindowOnSessionEnd: payload,
        }))
        .addCase(setUseHardwareAcceleration, (state, { payload }) => ({
            ...state,
            useHardwareAcceleration: payload,
        }))
        .addCase(setUnloadOnCloseToTray, (state, { payload }) => ({
            ...state,
            unloadOnCloseToTray: payload,
        }))
        .addCase(setLongBreakDuration, (state, { payload: { longBreakDuration } }) => ({
            ...state,
            longBreakDuration,
        }))
        .addCase(setMinFinishDuration, (state, { payload }) => ({
            ...state,
            minFinishDuration: payload,
        }))
        .addCase(extendCurrentSession, (state, { payload }) => ({
            ...state,
            // Same clock as `startTimer`: the extension is a nominal duration the
            // dev clock compresses (see `scaleMs`), so +5 lasts 2.5 seconds
            // outside production instead of a flat second or a real 5 minutes.
            targetTime: new Date().getTime() + scaleMs(payload * 1000),
            sessionDuration: state.sessionDuration ?? state.focusDuration,
            isFocusing: true,
            isRunning: true,
        }))
        .addCase(setDistractingList, (state, { payload }) => ({
            ...state,
            distractingList: payload,
        }))
        .addCase(setLabelColors, (state, { payload }) => ({
            ...state,
            labelColors: payload,
        }))
        .addCase(setBoardColorPalette, (state, { payload }) => ({
            ...state,
            boardColorPalette: payload,
        }))
        .addCase(setChosenRecord, (state, { payload: { record } }) => ({
            ...state,
            chosenRecord: record,
        }))
        .addCase(setTimerManager, (state, { payload: { manager } }) => ({
            ...state,
            timerManager: manager,
        }))
        .addCase(setSessionEnding, (state, { payload }) => ({
            ...state,
            sessionEnding: payload,
        }))
        .addCase(setMinimize, (state, { payload }) => ({
            ...state,
            minimize: payload,
            compact: false,
            currentTab: 'timer',
        }))
        .addCase(setCompact, (state, { payload }) => ({
            ...state,
            compact: payload,
            minimize: false,
            currentTab: payload ? 'timer' : state.currentTab,
        }))
        .addCase(setCompactAlwaysOnTop, (state, { payload }) => ({
            ...state,
            compactAlwaysOnTop: payload,
        }))
        .addCase(setInTray, (state, { payload }) => ({
            ...state,
            inTray: payload,
        }))
        .addCase(setContentOpacity, (state, { payload }) => ({
            ...state,
            contentOpacity: payload,
        }))
        .addCase(setThemeBackgroundOpacity, (state, { payload }) => ({
            ...state,
            themeBackgroundOpacity: payload,
        }))
        .addCase(setWallpaperPath, (state, { payload }) => ({
            ...state,
            wallpaperPath: payload,
        }))
        .addCase(setWallpaperDataUrl, (state, { payload }) => ({
            ...state,
            wallpaperDataUrl: payload,
        }))
        .addCase(setWallpaperOpacity, (state, { payload }) => ({
            ...state,
            wallpaperOpacity: payload,
        }))
        // Runtime state (the running clock, the window mode, the current tab)
        // is deliberately kept: a reset changes preferences, not what the user
        // was doing.
        .addCase(resetSettingsToDefaults, (state) => ({
            ...state,
            ...createDefaultSettings(),
            screenShotInterval: undefined,
            workSoundPath: undefined,
            shortBreakSoundPath: undefined,
            longBreakSoundPath: undefined,
            wallpaperPath: undefined,
            wallpaperDataUrl: undefined,
            customThemes: undefined,
        }));
});
