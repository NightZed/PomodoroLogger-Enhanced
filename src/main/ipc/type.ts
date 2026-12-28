import type { BaseResult } from 'get-windows';
import type { MergeChoices, MergePreview, SourceData } from '../../shared/dataMerger/dataMerger';
import type { ExportMeta } from '../../shared/dataTransfer/payload';
import type { ValidationIssue } from '../../shared/dataTransfer/validate';
import type { ImportSummary } from '../../shared/dataTransfer/importSummary';
import type { DbName, HistoryData } from '../db/types';
import type { AggPomodoroInfo } from '../../renderer/components/History/op';
import type { Language, LanguagePreference } from '../../shared/i18n';
import type { LogLevel } from '../../shared/log';
import type { WindowAttentionAction } from '../../shared/windowMode';
import type { DeleteKanbanItemsPayload, KanbanDeletionResult } from '../../shared/kanbanDeletion';
import type { CardMoveResult, MoveCardPayload } from '../../shared/cardMove';
import type { MoveCardInBoardPayload } from '../../shared/cardDrag';
import type { FinishedSessionPayload, FinishedSessionResult } from '../../shared/finishedSession';
import type {
    DataIssuesReport,
    DataRepairPayload,
    DataRepairResult,
} from '../../shared/dataRepair';
import type {
    RecalibrateSessionHoursOptions,
    RecalibrateSessionHoursResult,
    SessionHoursReport,
} from '../../shared/sessionHours';

import type {
    CardSessionsQuery,
    CardSessionsResult,
    BoardlessSessionsQuery,
    BoardlessSessionsResult,
    SessionEdit,
    SessionEditsResult,
    UnassignedSessionsQuery,
    UnassignedSessionsResult,
} from '../../shared/sessionEdits';
import type { TrayActionKey, TrayMenuItem } from '../../renderer/components/Timer/sessionState';

export type { TrayMenuItem };

export enum IpcEventName {
    Quit = 'quit',
    Restart = 'restart-app',
    SetTray = 'set-tray',
    /** Rebuilds the tray context menu from serializable entries, see `TrayMenuItem`. */
    SetTrayMenu = 'setTrayMenu',
    /** Replaces the tray hover text (also its accessible name). */
    SetTrayTooltip = 'setTrayTooltip',
    DownloadUpdate = 'download-update',
    CheckUpdate = 'check-update',
    InstallUpdate = 'install-update',
    ExportData = 'exportData',
    /** Replaces all data with the selected export file. */
    ImportData = 'importData',
    /** Reads and validates a file and returns the merge conflicts to choose. */
    PreviewMergeData = 'previewMergeData',
    /** Applies the merge with the user's choices for one preview token. */
    ApplyMergeData = 'applyMergeData',
    /** Drops a pending merge preview when the conflict dialog is cancelled. */
    CancelMergeData = 'cancelMergeData',
    /** Cascade-deletes cards/lists/boards and their derived rows in one transaction. */
    DeleteKanbanItems = 'deleteKanbanItems',
    /** Applies a batch of session edits (board / card / delete) in one transaction. */
    ApplySessionEdits = 'applySessionEdits',
    /** Lists sessions that no card counts, newest first. */
    ListUnassignedSessions = 'listUnassignedSessions',
    /** Lists the sessions one card counts, newest first. */
    ListCardSessions = 'listCardSessions',
    /** Lists sessions whose board is missing or no longer exists. */
    ListBoardlessSessions = 'listBoardlessSessions',
    /** Moves one card to another list, migrating its sessions' board. */
    MoveCardToBoard = 'moveCardToBoard',
    /** Reorders / re-columns one card inside a board, in one transaction. */
    MoveCardInBoard = 'moveCardInBoard',
    /** Counts cards/lists/moves/refs that no longer resolve. */
    ScanDataIssues = 'scanDataIssues',
    /** Deletes or repairs the rows the data check reported. */
    RepairData = 'repairData',
    /** Previews sessions whose app hours disagree with their own total. */
    ScanSessionHours = 'scanSessionHours',
    /** Rewrites the selected groups so the app hours add up to the total. */
    RecalibrateSessionHours = 'recalibrateSessionHours',
    /** Writes a finished pomodoro and credits it to its board/card, atomically. */
    RecordFinishedSession = 'recordFinishedSession',
    SelectWallpaper = 'selectWallpaper',
    /** Picks an audio file for one of the session-end reminders. */
    SelectSound = 'selectSound',
    ActiveWin = 'activeWin',
    OpenAtLogin = 'openAtLogin',
    MinimizeWindow = 'minimizeWindow',
    CompactWindow = 'compactWindow',
    OpenDevTools = 'openDevTools',
    Notify = 'notify',
    FocusOnWindow = 'focusOnWindow',
    /** Brings the window back for a dialog it could not show; see `attention.ts`. */
    ShowWindowForAttention = 'showWindowForAttention',
    DesktopSource = 'desktopSource',
    OpenExternal = 'openExternal',
    /** Opens the database/screenshot folder in the OS file manager. */
    OpenDataDir = 'openDataDir',
    /** Opens the folder that holds app.log / crash.log / active-win.log. */
    OpenLogDir = 'openLogDir',
    /** Returns where the logs are and the id that prefixes every line. */
    LogInfo = 'logInfo',
    /** Fire-and-forget renderer crash report, written synchronously. */
    ReportError = 'reportError',
    /**
     * Fire-and-forget report of a write/read that lost data (a finished
     * pomodoro that could not be saved). Written to `data.log`; unlike a crash
     * report it does not restore the window.
     */
    ReportDataFailure = 'reportDataFailure',
    /** Applies a new log level without restarting. */
    SetLogLevel = 'setLogLevel',
    SaveScreenshot = 'saveScreenshot',
    DeleteScreenshots = 'deleteScreenshots',
    ClearUserFiles = 'clearUserFiles',
    SetNativeTheme = 'setNativeTheme',
    /** Tells the main process to switch its own copy (tray, dialogs, updater). */
    SetLanguage = 'setLanguage',
    WindowAction = 'windowAction',
    /** Renderer driven move of the maximized title bar, see `WindowDragPhase`. */
    WindowDrag = 'windowDrag',
    /** Window state, asked once when the renderer mounts (see `WindowState`). */
    WindowState = 'windowState',
    /**
     * The update state the main process holds, asked once when the renderer
     * mounts so a reload restores the chip (see `UpdateStatePayload`).
     */
    UpdateState = 'updateState',
    /**
     * Tracks whether a finished pomodoro is still waiting for its confirmation:
     * the app refuses to quit while it is, because the staged record is not
     * written to the database until then.
     */
    SetUnconfirmedSession = 'setUnconfirmedSession',
}

/**
 * Channels of the database bridge. Kept separate from `IpcEventName`: these
 * are invoked directly by `renderer/dbs.ts`, not exposed as one method per
 * enum entry.
 */
export enum DbEventName {
    Request = 'db:request',
    Ready = 'db:ready',
}

/**
 * Events pushed from the main process to the renderer.
 *
 * They are intentionally kept out of `IpcEventName`: `src/renderer/app.tsx`
 * turns every `IpcEventName` into a request/response wrapper on `window.api`,
 * while these are one-way notifications.
 */
export enum UpdateEventName {
    Available = 'update-available',
    NotAvailable = 'update-not-available',
    Error = 'update-error',
    Progress = 'download-progress',
    Downloaded = 'update-downloaded',
}

/**
 * Window events pushed from the main process to the renderer.
 *
 * Kept out of `IpcEventName` for the same reason as `UpdateEventName`: the
 * bridge in `src/renderer/app.tsx` turns every `IpcEventName` into a
 * request/response call, while these are one-way notifications.
 *
 * `MaximizedChanged` carries a plain boolean (`win.isMaximized()`). It exists
 * because on Windows a *transparent* window is not a real maximized window --
 * Electron emulates it by resizing to the display work area (see
 * `NativeWindowViews::Maximize`) -- so the renderer's caption buttons cannot
 * read the state from anywhere else, and the window has to be able to report it.
 *
 * `TrayChanged` carries whether the user sent the window to the tray by
 * closing it. It is NOT "the window is not visible": a plain minimize
 * (`Win+Down`, the caption button) also takes the window off screen, but the
 * user is coming straight back and the pages must behave as they do on screen.
 * Only the main process knows the intention (its `close` handler is what enters
 * the tray), so the renderer cannot derive this from `document.visibilityState`
 * -- which additionally reports `hidden` for a window merely covered by another
 * one.
 */
export enum WindowEventName {
    MaximizedChanged = 'window-maximized-changed',
    TrayChanged = 'window-tray-changed',
    /**
     * The window is about to be closed by the system (`Alt+F4`). The main
     * process intercepts the key so the renderer can drop what it only keeps
     * for the screen, paint, and then ask for the close -- the same path the
     * caption button takes. Without this the window would hide before that
     * paint, and the panel would be missing from the frame the system keeps for
     * the next restore (see `windowHideIntent.ts`).
     */
    CloseRequested = 'window-close-requested',
    /** Quit was refused because a finished pomodoro still awaits confirmation. */
    QuitBlocked = 'window-quit-blocked',
    /**
     * The user is dragging an edge (true) or stopped more than
     * `RESIZE_IDLE_MS` ago (false). Pushed, not polled: the renderer switches
     * the window's rounded border off for the duration, because a rounded 1px
     * frame on the clipping container costs an extra full-window composite pass
     * on every frame of a live resize (see `Main` in Application.tsx).
     */
    ResizingChanged = 'window-resizing-changed',
}

/**
 * Events pushed from the main process when the user clicks a tray entry.
 *
 * The renderer used to hand main a set of click callbacks through
 * `@electron/remote`. IPC cannot serialize functions, so the menu now carries
 * only a `TrayActionKey` and the click comes back here; the Timer still owns
 * the action itself.
 */
export enum TrayEventName {
    Action = 'tray-action',
}

/** Phase of the update flow the error occurred in. */
export type UpdatePhase = 'check' | 'download' | 'install';

export type UpdateErrorPayload = {
    phase: UpdatePhase;
    message: string;
    /**
     * True when the check was skipped rather than failed (for example because
     * the app is not packaged). The page that asked for the check reports it
     * itself, so the app wide error notice stays quiet.
     */
    skipped?: boolean;
};

/** Payload of `UpdateEventName.Available`, see `AutoUpdater`. */
export type UpdateInfoPayload = {
    version: string;
    releaseName?: string;
    releaseNotes?: string;
    /**
     * Installer size in bytes, from electron-updater's `files[0].size`. The
     * available chip shows it before the first progress event; a differential
     * download's progress total can differ and travels separately.
     */
    size?: number;
};

/** Payload of `UpdateEventName.Progress`. */
export type UpdateProgressPayload = {
    percent: number;
    /**
     * Current speed over the main process's 5s window. electron-updater's own
     * `bytesPerSecond` is the average since the download started, so it lags a
     * speed change; the chip needs the current value.
     */
    bytesPerSecond: number;
    transferred: number;
    total: number;
};

/**
 * What the main process can hand to a renderer that mounts after the page
 * reloaded.
 *
 * A renderer that reloads loses the update store, while the download keeps
 * running in the main process. Events only report changes, so a finished
 * download would never reach the new page; this snapshot is the one value it
 * asks for on mount instead. `installing` is absent on purpose: the app is on
 * its way out, and a reload that raced it has nothing useful to restore.
 */
export type UpdateStatePayload =
    | { phase: 'available'; info: UpdateInfoPayload }
    | { phase: 'downloading'; info: UpdateInfoPayload; progress: UpdateProgressPayload }
    | { phase: 'downloaded'; info: UpdateInfoPayload }
    | {
          phase: 'error';
          info: UpdateInfoPayload;
          failedPhase: 'download' | 'install';
          message: string;
      };

/** The icon payload drawn by the renderer and installed by the main process. */
export type TrayIconPayload = {
    src: string;
    scaleFactor: number;
};

/** Values accepted by Electron's `nativeTheme.themeSource`. */
export type NativeThemeSource = 'light' | 'dark' | 'system';

/**
 * Theme settings the main process already resolved before the window exists
 * (see `init.ts readInitialSettings`). Handed to the renderer so its very first
 * paint uses the persisted theme instead of the reducer's default.
 */
export type InitialThemeSetting = {
    themeId?: string;
    lightThemeId?: string;
    darkThemeId?: string;
    followSystemTheme: boolean;
    /**
     * Page background of the palette active at startup. Preload paints it
     * behind the splash so the loading screen matches the chosen theme
     * instead of the fixed light/dark placeholders in `index.html`.
     */
    splashBackground?: string;
};

/**
 * Language settings the main process already resolved before the window exists
 * (see `init.ts readInitialSettings`). Handed over the same way as the theme so
 * the first paint is already in the persisted language instead of flashing the
 * English default.
 *
 * Two values travel because `'system'` cannot be resolved in the renderer: the
 * preference is what the settings page shows, `systemLanguage` is what
 * `app.getLocale()` reported.
 */
export type InitialLanguageSetting = {
    /** Persisted preference; `'system'` means "follow the OS". */
    language: LanguagePreference;
    /** `app.getLocale()` mapped to a shipped language. */
    systemLanguage: Language;
};

/**
 * What an export actually did.
 *
 * The dialog is cancellable, so "wrote a file" is only one of the possible
 * outcomes and the renderer has to be able to tell them apart before it says
 * anything.
 */
export type ExportResult =
    { status: 'cancelled' } | { status: 'written'; filePath: string; meta: ExportMeta };

/**
 * What an import actually did.
 *
 * `invalid` is the case this exists for: nothing was written, the file was
 * left alone, and `issues` says exactly what in it is wrong. It is reported as
 * a value rather than thrown so the renderer can show the findings in a dialog
 * instead of a rejected promise nobody handles.
 *
 * The restart is the renderer's decision (`warnings` has to be seen first),
 * so it is not done here.
 */
/**
 * A crash or uncaught error reported by the renderer.
 *
 * The renderer is the only place that knows about React render failures, so it
 * sends this before showing the error page. It travels as a `send` (not an
 * `invoke`): a crash report must not depend on the main process answering.
 */
export interface RendererErrorPayload {
    /** `component` is used by a nested boundary (e.g. the Timer page). */
    kind: 'react' | 'window-error' | 'unhandledrejection' | 'component';
    /** Optional area, e.g. `timer`; free-form but length limited. */
    scope?: string;
    message: string;
    stack?: string;
    componentStack?: string;
    /** ISO timestamp from the renderer, for correlating with its own output. */
    timestamp: string;
    /** Page URL, so a dev-server crash is distinguishable from a packaged one. */
    href: string;
    /** Active tab, when the renderer could still read its own state. */
    tab?: string;
    /**
     * Occurrences of this fingerprint since the app started. The renderer only
     * sends a report on the first occurrence and then once per aggregation
     * window, so this is what tells a single failure from a burst.
     */
    count?: number;
}

export interface LogInfo {
    dir: string;
    sessionId: string;
}

/**
 * A renderer-side failure that lost data, e.g. a finished pomodoro the main
 * process never received because the payload could not cross the IPC
 * boundary.
 *
 * It is not a crash: the window keeps working, the user gets a normal message,
 * and nothing has to be restored. What it needs is a line in `data.log` with
 * the ids the user could otherwise not reconstruct.
 */
export interface RendererDataFailurePayload {
    /** Where it happened, e.g. `timer.finished-session`. */
    scope: string;
    message: string;
    /** `key=value` context only the renderer knows (session id, board id, ...). */
    context?: string;
    stack?: string;
    /** ISO timestamp from the renderer, for correlating with its own output. */
    timestamp: string;
    /** Occurrences since the app started, see `RendererErrorPayload.count`. */
    count?: number;
}

export type ImportResult =
    | { status: 'cancelled' }
    | { status: 'invalid'; issues: ValidationIssue[] }
    | { status: 'imported'; summary: ImportSummary; meta: ExportMeta };

export type PreviewMergeResult =
    | { status: 'cancelled' }
    | { status: 'invalid'; issues: ValidationIssue[] }
    | { status: 'ready'; token: string; preview: MergePreview; meta: ExportMeta };

export interface ApplyMergePayload {
    token: string;
    choices: MergeChoices;
}

export interface CancelMergePayload {
    token: string;
}

/**
 * The complete surface exposed to the renderer by `src/main/preload.ts`.
 *
 * Request methods use `ipcRenderer.invoke` (the main side registers
 * `ipcMain.handle`); one-way commands use `send`. Event subscriptions return
 * their own unsubscribe function, so a component never receives `ipcRenderer`
 * itself.
 */
export type ExposedAPI = {
    readonly platform: NodeJS.Platform;
    /**
     * Whether this renderer runs inside an installed (packaged) build.
     * `false` for `electron .`, `pnpm start:prod`, tests and plain browsers,
     * i.e. every build the developer runs from the checkout.
     */
    readonly isPackaged: boolean;
    /**
     * Theme resolved by the main process before this window was created.
     * `undefined` only when the renderer was not started by the app (e.g. a
     * plain browser or a test).
     */
    readonly initialTheme?: InitialThemeSetting;
    /**
     * Language resolved by the main process before this window was created.
     * `undefined` only when the renderer was not started by the app (e.g. a
     * plain browser or a test).
     */
    readonly initialLanguage?: InitialLanguageSetting;

    [IpcEventName.ImportData](): Promise<ImportResult>;
    [IpcEventName.PreviewMergeData](): Promise<PreviewMergeResult>;
    [IpcEventName.ApplyMergeData](payload: ApplyMergePayload): Promise<ImportResult>;
    [IpcEventName.CancelMergeData](payload: CancelMergePayload): Promise<void>;
    [IpcEventName.DeleteKanbanItems](
        payload: DeleteKanbanItemsPayload
    ): Promise<KanbanDeletionResult>;
    [IpcEventName.ApplySessionEdits](edits: SessionEdit[]): Promise<SessionEditsResult>;
    [IpcEventName.ListUnassignedSessions](
        query: UnassignedSessionsQuery
    ): Promise<UnassignedSessionsResult>;
    [IpcEventName.ListCardSessions](query: CardSessionsQuery): Promise<CardSessionsResult>;
    [IpcEventName.ListBoardlessSessions](
        query: BoardlessSessionsQuery
    ): Promise<BoardlessSessionsResult>;
    [IpcEventName.MoveCardToBoard](payload: MoveCardPayload): Promise<CardMoveResult>;
    [IpcEventName.MoveCardInBoard](payload: MoveCardInBoardPayload): Promise<CardMoveResult>;
    [IpcEventName.ScanDataIssues](logScan?: boolean): Promise<DataIssuesReport>;
    [IpcEventName.RepairData](payload: DataRepairPayload): Promise<DataRepairResult>;
    [IpcEventName.ScanSessionHours](logScan?: boolean): Promise<SessionHoursReport>;
    [IpcEventName.RecalibrateSessionHours](
        options: RecalibrateSessionHoursOptions
    ): Promise<RecalibrateSessionHoursResult>;
    [IpcEventName.RecordFinishedSession](
        payload: FinishedSessionPayload
    ): Promise<FinishedSessionResult>;
    [IpcEventName.SelectWallpaper](): Promise<string | undefined>;
    [IpcEventName.SelectSound](): Promise<string | undefined>;
    [IpcEventName.ExportData](): Promise<ExportResult>;
    [IpcEventName.ActiveWin](): Promise<BaseResult | undefined>;
    [IpcEventName.OpenAtLogin](on: boolean): Promise<void>;
    [IpcEventName.MinimizeWindow](on: boolean): Promise<void>;
    [IpcEventName.CompactWindow](on: boolean, alwaysOnTop?: boolean): Promise<void>;
    [IpcEventName.OpenDevTools](): Promise<void>;
    [IpcEventName.Notify](title: string, body: string): Promise<void>;
    [IpcEventName.FocusOnWindow](revealFromTray?: boolean): Promise<void>;
    [IpcEventName.DesktopSource](): Promise<DesktopSourceInfo | undefined>;
    [IpcEventName.OpenDataDir](): Promise<void>;
    [IpcEventName.OpenLogDir](): Promise<void>;
    [IpcEventName.LogInfo](): Promise<LogInfo>;
    [IpcEventName.SetTrayMenu](items: TrayMenuItem[]): Promise<void>;
    [IpcEventName.WindowAction](action: WindowAction): Promise<void>;
    [IpcEventName.WindowDrag](phase: WindowDragPhase): Promise<void>;
    [IpcEventName.WindowState](): Promise<WindowState>;
    [IpcEventName.UpdateState](): Promise<UpdateStatePayload | null>;

    quit(): void;
    restart(): void;
    reportError(payload: RendererErrorPayload): void;
    reportDataFailure(payload: RendererDataFailurePayload): void;
    setLogLevel(level: LogLevel): void;
    downloadUpdate(): void;
    checkUpdate(): void;
    installUpdate(): void;
    setTrayImage(payload: TrayIconPayload): void;
    setTrayTooltip(tooltip: string): void;
    openExternal(url: string): void;
    setNativeTheme(source: NativeThemeSource): void;
    setLanguage(language: Language): void;
    /**
     * Recovers the window from the mini strip or the tray so a dialog can be
     * seen. `normal` restores 1440x960; `focus` keeps the size (a compact or
     * user-sized window was closed with its own dimensions).
     */
    [IpcEventName.ShowWindowForAttention](action: WindowAttentionAction): Promise<void>;
    /**
     * The one piece of state the quit guard needs from the renderer. `true`
     * while a finished session sits in memory waiting for the ending mask to be
     * confirmed; writing that record only happens on confirmation.
     */
    setUnconfirmedSession(has: boolean): void;
    /** Quit was refused; the renderer brings the ending mask to the front. */
    onWindowQuitBlocked(listener: () => void): () => void;

    saveScreenshot(dataUrl: string): Promise<string>;
    deleteScreenshots(paths: string[]): Promise<void>;
    clearUserFiles(): Promise<void>;

    dbReady(): Promise<void>;
    dbRequest(name: DbName, operation: string, args: unknown[]): Promise<unknown>;

    onUpdateAvailable(listener: (info: UpdateInfoPayload) => void): () => void;
    onUpdateNotAvailable(listener: (info: UpdateInfoPayload) => void): () => void;
    onUpdateProgress(listener: (progress: UpdateProgressPayload) => void): () => void;
    onUpdateDownloaded(listener: (info: UpdateInfoPayload) => void): () => void;
    onUpdateError(listener: (payload: UpdateErrorPayload) => void): () => void;
    onWindowMaximizedChanged(listener: (maximized: boolean) => void): () => void;
    onWindowResizingChanged(listener: (resizing: boolean) => void): () => void;
    /**
     * The window left the screen (`true`) or came back (`false`). Pushed, not
     * polled; the first value comes from `windowState()`, because a renderer
     * that reloads while the window is in the tray would otherwise wait for the
     * next change. See `WindowEventName.TrayChanged`.
     */
    onWindowTrayChanged(listener: (inTray: boolean) => void): () => void;
    /**
     * The system asked to close the window (`Alt+F4`). The renderer answers by
     * going through `requestClose()`, i.e. dropping content, painting, and then
     * sending `WindowAction('close')`.
     */
    onWindowCloseRequested(listener: () => void): () => void;
    onTrayAction(listener: (key: TrayActionKey) => void): () => void;
};

/**
 * Caption button actions for the frameless window, handled in ipc.ts.
 * `close` goes through init.ts's close handler, which hides the window to tray.
 */
export type WindowAction = 'minimize' | 'maximize' | 'close';

/**
 * Phase of a title bar drag the renderer drives.
 *
 * The maximized window cannot use the native drag region: on Windows a
 * transparent window is never really maximized (Electron resizes it to the work
 * area instead, see `NativeWindowViews::Maximize`), so Windows' own "dragging a
 * maximized window restores it" move never runs and the window would just be
 * carried away at full size. The title bar therefore turns the press over to
 * the renderer while the window is maximized (see `AppTitleBar`), which reports
 * only the two ends of the gesture here; the main process follows the cursor
 * itself, see `windowDrag.ts`.
 */
export type WindowDragPhase = 'start' | 'end';

/** Window state the renderer's caption buttons mirror. */
export type WindowState = {
    maximized: boolean;
    /**
     * The user closed the window to the tray. Not "the window is minimized or
     * hidden": a plain minimize keeps the pages on their normal schedule (see
     * `isWindowInTray`). Asked once on mount because the pushed `TrayChanged`
     * events only report changes.
     */
    inTray: boolean;
};

/**
 * Identifiers of the `desktopCapturer` source that belongs to the display which
 * hosts the app window.
 *
 * The main process derives the window bounds itself; the renderer no longer
 * sends coordinates (it used `@electron/remote` for that).
 *
 * Only the string fields are sent over IPC: `thumbnail` is a `NativeImage` and
 * cannot be structured-cloned by the IPC layer.
 */
export type DesktopSourceInfo = {
    id: string;
    display_id: string;
};

export enum WorkerMessageType {
    PreviewMerge = 'PreviewMerge',
    ApplyMerge = 'ApplyMerge',
    AggregateHistory = 'AggregateHistory',
}

export type WorkerMessagePayload = {
    [WorkerMessageType.PreviewMerge]: {
        local: SourceData;
        external: SourceData;
    };
    [WorkerMessageType.ApplyMerge]: {
        local: SourceData;
        external: SourceData;
        choices: MergeChoices;
    };
    [WorkerMessageType.AggregateHistory]: HistoryData;
};

export type WorkerResponsePayload = {
    [WorkerMessageType.PreviewMerge]: {
        preview: MergePreview;
    };
    [WorkerMessageType.ApplyMerge]: {
        merged: SourceData;
        rehomed: { cardId: string; listId: string }[];
    };
    [WorkerMessageType.AggregateHistory]: AggPomodoroInfo;
};

export type WorkerMessage<T extends WorkerMessageType = WorkerMessageType> = {
    type: T;
    payload: WorkerMessagePayload[T];
    id?: number;
};

export type WorkerResponse<T extends WorkerMessageType = WorkerMessageType> = {
    type: T;
    payload: WorkerResponsePayload[T];
    id: number;
    error?: string;
};
