import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { IpcRendererEvent } from 'electron';
import {
    DbEventName,
    IpcEventName,
    TrayEventName,
    UpdateEventName,
    WindowEventName,
} from './ipc/type';
import type {
    ApplyMergePayload,
    CancelMergePayload,
    DesktopSourceInfo,
    ExportResult,
    ExposedAPI,
    ImportResult,
    LogInfo,
    PreviewMergeResult,
    RendererErrorPayload,
    RendererDataFailurePayload,
    TrayIconPayload,
    UpdateErrorPayload,
    UpdateInfoPayload,
    UpdateProgressPayload,
    UpdateStatePayload,
    WindowAction,
    WindowDragPhase,
    WindowState,
} from './ipc/type';
import type { BaseResult } from 'get-windows';
import type { DbName } from './db/types';
import type { LogLevel } from '../shared/log';
import type { DeleteKanbanItemsPayload, KanbanDeletionResult } from '../shared/kanbanDeletion';
import type { CardMoveResult, MoveCardPayload } from '../shared/cardMove';
import type { MoveCardInBoardPayload } from '../shared/cardDrag';
import type { FinishedSessionPayload, FinishedSessionResult } from '../shared/finishedSession';
import type { DataIssuesReport, DataRepairPayload, DataRepairResult } from '../shared/dataRepair';
import type {
    RecalibrateSessionHoursOptions,
    RecalibrateSessionHoursResult,
    SessionHoursReport,
} from '../shared/sessionHours';
import type {
    CardSessionsQuery,
    CardSessionsResult,
    BoardlessSessionsQuery,
    BoardlessSessionsResult,
    SessionEdit,
    SessionEditsResult,
    UnassignedSessionsQuery,
    UnassignedSessionsResult,
} from '../shared/sessionEdits';
import type { TrayActionKey } from '../renderer/components/Timer/sessionState';
import { parseInitialTheme } from './ipc/initialTheme';
import { parseInitialLanguage } from './ipc/initialLanguage';
import { parseBuildInfo } from './ipc/buildInfo';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
    ipcRenderer.invoke(channel, ...args) as Promise<T>;

const send = (channel: string, ...args: unknown[]): void => {
    ipcRenderer.send(channel, ...args);
};

/**
 * Wraps an `ipcRenderer` event listener and returns the matching unsubscribe
 * function. The renderer never gets the Electron event object (and therefore
 * never gets `event.sender` or any other IPC internals).
 */
function subscribe<Args extends unknown[]>(
    channel: string,
    listener: (...args: Args) => void
): () => void {
    const wrapped = (_event: IpcRendererEvent, ...args: Args) => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => {
        ipcRenderer.removeListener(channel, wrapped);
    };
}

/**
 * Sandboxed preload scripts have a small `process` polyfill. Keep a browser
 * fallback so the API also works if a future Electron changes that surface.
 */
function currentPlatform(): NodeJS.Platform {
    if (typeof process !== 'undefined' && process.platform) {
        return process.platform;
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    if (ua.includes('Mac')) {
        return 'darwin';
    }
    if (ua.includes('Win')) {
        return 'win32';
    }
    return 'linux';
}

const initialTheme =
    typeof process !== 'undefined' && Array.isArray(process.argv)
        ? parseInitialTheme(process.argv)
        : undefined;

// Runs before the page renders: the splash's CSS reads this variable so it
// paints the active palette's background from the first frame.
if (initialTheme?.splashBackground) {
    webFrame.insertCSS(`:root { --pl-splash-bg: ${initialTheme.splashBackground}; }`);
}

const api: ExposedAPI = {
    platform: currentPlatform(),
    isPackaged:
        typeof process !== 'undefined' && Array.isArray(process.argv)
            ? parseBuildInfo(process.argv)
            : false,
    initialTheme,
    initialLanguage:
        typeof process !== 'undefined' && Array.isArray(process.argv)
            ? parseInitialLanguage(process.argv)
            : undefined,

    [IpcEventName.ImportData]: () => invoke<ImportResult>(IpcEventName.ImportData),
    [IpcEventName.PreviewMergeData]: () =>
        invoke<PreviewMergeResult>(IpcEventName.PreviewMergeData),
    [IpcEventName.ApplyMergeData]: (payload: ApplyMergePayload) =>
        invoke<ImportResult>(IpcEventName.ApplyMergeData, payload),
    [IpcEventName.CancelMergeData]: (payload: CancelMergePayload) =>
        invoke<void>(IpcEventName.CancelMergeData, payload),
    [IpcEventName.DeleteKanbanItems]: (payload: DeleteKanbanItemsPayload) =>
        invoke<KanbanDeletionResult>(IpcEventName.DeleteKanbanItems, payload),
    [IpcEventName.ApplySessionEdits]: (edits: SessionEdit[]) =>
        invoke<SessionEditsResult>(IpcEventName.ApplySessionEdits, edits),
    [IpcEventName.ListUnassignedSessions]: (query: UnassignedSessionsQuery) =>
        invoke<UnassignedSessionsResult>(IpcEventName.ListUnassignedSessions, query),
    [IpcEventName.ListCardSessions]: (query: CardSessionsQuery) =>
        invoke<CardSessionsResult>(IpcEventName.ListCardSessions, query),
    [IpcEventName.ListBoardlessSessions]: (query: BoardlessSessionsQuery) =>
        invoke<BoardlessSessionsResult>(IpcEventName.ListBoardlessSessions, query),
    [IpcEventName.MoveCardToBoard]: (payload: MoveCardPayload) =>
        invoke<CardMoveResult>(IpcEventName.MoveCardToBoard, payload),
    [IpcEventName.MoveCardInBoard]: (payload: MoveCardInBoardPayload) =>
        invoke<CardMoveResult>(IpcEventName.MoveCardInBoard, payload),
    [IpcEventName.ScanDataIssues]: (logScan?: boolean) =>
        invoke<DataIssuesReport>(IpcEventName.ScanDataIssues, logScan),
    [IpcEventName.RepairData]: (payload: DataRepairPayload) =>
        invoke<DataRepairResult>(IpcEventName.RepairData, payload),
    [IpcEventName.ScanSessionHours]: (logScan?: boolean) =>
        invoke<SessionHoursReport>(IpcEventName.ScanSessionHours, logScan),
    [IpcEventName.RecalibrateSessionHours]: (options: RecalibrateSessionHoursOptions) =>
        invoke<RecalibrateSessionHoursResult>(IpcEventName.RecalibrateSessionHours, options),
    [IpcEventName.RecordFinishedSession]: (payload: FinishedSessionPayload) =>
        invoke<FinishedSessionResult>(IpcEventName.RecordFinishedSession, payload),
    [IpcEventName.SelectWallpaper]: () => invoke<string | undefined>(IpcEventName.SelectWallpaper),
    [IpcEventName.SelectSound]: () => invoke<string | undefined>(IpcEventName.SelectSound),
    [IpcEventName.ExportData]: () => invoke<ExportResult>(IpcEventName.ExportData),
    [IpcEventName.ActiveWin]: () => invoke<BaseResult | undefined>(IpcEventName.ActiveWin),
    [IpcEventName.OpenAtLogin]: (on) => invoke<void>(IpcEventName.OpenAtLogin, on),
    [IpcEventName.MinimizeWindow]: (on) => invoke<void>(IpcEventName.MinimizeWindow, on),
    [IpcEventName.CompactWindow]: (on, alwaysOnTop) =>
        invoke<void>(IpcEventName.CompactWindow, on, alwaysOnTop),
    [IpcEventName.OpenDevTools]: () => invoke<void>(IpcEventName.OpenDevTools),
    [IpcEventName.Notify]: (title, body) => invoke<void>(IpcEventName.Notify, title, body),
    [IpcEventName.FocusOnWindow]: (revealFromTray) =>
        invoke<void>(IpcEventName.FocusOnWindow, revealFromTray),
    [IpcEventName.ShowWindowForAttention]: (action) =>
        invoke<void>(IpcEventName.ShowWindowForAttention, action),
    [IpcEventName.DesktopSource]: () =>
        invoke<DesktopSourceInfo | undefined>(IpcEventName.DesktopSource),
    [IpcEventName.OpenDataDir]: () => invoke<void>(IpcEventName.OpenDataDir),
    [IpcEventName.OpenLogDir]: () => invoke<void>(IpcEventName.OpenLogDir),
    [IpcEventName.LogInfo]: () => invoke<LogInfo>(IpcEventName.LogInfo),
    [IpcEventName.SetTrayMenu]: (items) => invoke<void>(IpcEventName.SetTrayMenu, items),
    [IpcEventName.WindowAction]: (action: WindowAction) =>
        invoke<void>(IpcEventName.WindowAction, action),
    [IpcEventName.WindowDrag]: (phase: WindowDragPhase) =>
        invoke<void>(IpcEventName.WindowDrag, phase),
    [IpcEventName.WindowState]: () => invoke<WindowState>(IpcEventName.WindowState),
    [IpcEventName.UpdateState]: () => invoke<UpdateStatePayload | null>(IpcEventName.UpdateState),

    quit: () => send(IpcEventName.Quit),
    setUnconfirmedSession: (has: boolean) => send(IpcEventName.SetUnconfirmedSession, has),
    restart: () => send(IpcEventName.Restart),
    reportError: (payload: RendererErrorPayload) => send(IpcEventName.ReportError, payload),
    reportDataFailure: (payload: RendererDataFailurePayload) =>
        send(IpcEventName.ReportDataFailure, payload),
    setLogLevel: (level: LogLevel) => send(IpcEventName.SetLogLevel, level),
    downloadUpdate: () => send(IpcEventName.DownloadUpdate),
    checkUpdate: () => send(IpcEventName.CheckUpdate),
    installUpdate: () => send(IpcEventName.InstallUpdate),
    setTrayImage: (payload: TrayIconPayload) => send(IpcEventName.SetTray, payload),
    setTrayTooltip: (tooltip: string) => send(IpcEventName.SetTrayTooltip, tooltip),
    openExternal: (url: string) => send(IpcEventName.OpenExternal, url),
    setNativeTheme: (source) => send(IpcEventName.SetNativeTheme, source),
    setLanguage: (language) => send(IpcEventName.SetLanguage, language),

    saveScreenshot: (dataUrl: string) => invoke<string>(IpcEventName.SaveScreenshot, dataUrl),
    deleteScreenshots: (paths: string[]) => invoke<void>(IpcEventName.DeleteScreenshots, paths),
    clearUserFiles: () => invoke<void>(IpcEventName.ClearUserFiles),

    dbReady: () => invoke<void>(DbEventName.Ready),
    dbRequest: (name: DbName, operation: string, args: unknown[]) =>
        invoke<unknown>(DbEventName.Request, name, operation, args),

    onUpdateAvailable: (listener: (info: UpdateInfoPayload) => void) =>
        subscribe(UpdateEventName.Available, listener),
    onUpdateNotAvailable: (listener: (info: UpdateInfoPayload) => void) =>
        subscribe(UpdateEventName.NotAvailable, listener),
    onUpdateProgress: (listener: (progress: UpdateProgressPayload) => void) =>
        subscribe(UpdateEventName.Progress, listener),
    onUpdateDownloaded: (listener: (info: UpdateInfoPayload) => void) =>
        subscribe(UpdateEventName.Downloaded, listener),
    onUpdateError: (listener: (payload: UpdateErrorPayload) => void) =>
        subscribe(UpdateEventName.Error, listener),
    onWindowMaximizedChanged: (listener: (maximized: boolean) => void) =>
        subscribe(WindowEventName.MaximizedChanged, listener),
    onWindowResizingChanged: (listener: (resizing: boolean) => void) =>
        subscribe(WindowEventName.ResizingChanged, listener),
    onWindowTrayChanged: (listener: (inTray: boolean) => void) =>
        subscribe(WindowEventName.TrayChanged, listener),
    onWindowCloseRequested: (listener: () => void) =>
        subscribe(WindowEventName.CloseRequested, listener),
    onWindowQuitBlocked: (listener: () => void) => subscribe(WindowEventName.QuitBlocked, listener),
    onTrayAction: (listener: (key: TrayActionKey) => void) =>
        subscribe(TrayEventName.Action, listener),
};

contextBridge.exposeInMainWorld('api', api);
