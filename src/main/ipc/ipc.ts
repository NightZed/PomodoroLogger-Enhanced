import {
    ipcMain,
    dialog,
    app,
    nativeImage,
    Notification,
    desktopCapturer,
    nativeTheme,
    screen,
} from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import {
    ApplyMergePayload,
    CancelMergePayload,
    DesktopSourceInfo,
    ExportResult,
    ImportResult,
    IpcEventName,
    PreviewMergeResult,
    RendererDataFailurePayload,
    RendererErrorPayload,
    WindowDragPhase,
    WorkerMessageType,
    WindowAction,
} from './type';
import type { NativeThemeSource, TrayMenuItem } from './type';
import { sendWorkerMessage } from '../worker/fork';
import { promisify } from 'util';
import { readFile, writeFile } from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import notifyIcon from '../../res/icon.png';
import { writeAllFile } from '../io/write';
import {
    isWindowInTray,
    revealWindow,
    rebuildTrayMenu,
    setMenuItems,
    setSkipTaskbar,
    setTrayTooltip,
    suppressResizingNotification,
    win,
} from '../init';
import { getMainLanguage, m, setMainLanguage } from '../i18n';
import type { Language } from '../../shared/i18n';
import { readAllData } from '../io/read';
import { showOpenFileDialog } from '../fileDialog';
import { activeWin } from '../activeWin';
import { startWindowDrag, stopWindowDrag } from './windowDrag';
import {
    buildExportFileName,
    buildExportPayload,
    unwrapImportPayload,
} from '../../shared/dataTransfer/payload';
import { validateSourceData } from '../../shared/dataTransfer/validate';
import { analyzeImport, buildImportLogGroups } from '../../shared/dataTransfer/importSummary';
import {
    buildAppHoursLogGroups,
    buildIssueLogGroups,
    countAppHoursStates,
    countDanglingEntries,
    pushLogGroup,
    type AppHoursLogEntry,
    type IssueLogContext,
    type LogGroup,
} from '../../shared/dataLog';
import type { ExportMeta } from '../../shared/dataTransfer/payload';
import type { SourceData } from '../../shared/dataMerger/dataMerger';
import { initializeDbIpc } from '../db/ipc';
import { openExternalUrl } from '../openExternal';
import { openDataDir } from '../openDataDir';
import { openLogDir } from '../openLogDir';
import { configureLogging, formatTimestamp, getLogDir, getSessionId, log, logError } from '../log';
import { LOG_LEVELS } from '../../shared/log';
import type { LogLevel } from '../../shared/log';
import { clearUserFiles, deleteScreenshots, saveScreenshot } from '../userFiles';
import {
    assertBoolean,
    assertDeleteKanbanItemsPayload,
    assertOpenExternalUrl,
    assertRendererDataFailurePayload,
    assertRendererErrorPayload,
    assertOptionalBoolean,
    assertScreenshotDataUrl,
    assertScreenshotPaths,
    assertSessionEdits,
    assertMoveCardPayload,
    assertMoveCardInBoardPayload,
    assertDataRepairPayload,
    assertRecalibrateSessionHours,
    assertFinishedSessionPayload,
    assertString,
    assertTrayMenuItems,
    assertTrayTooltip,
    assertUnassignedSessionsQuery,
    assertCardSessionsQuery,
    assertBoardlessSessionsQuery,
    assertApplyMergePayload,
    assertCancelMergePayload,
    assertOneOf,
} from './validate';
import type { Validator } from './validate';
import { deleteKanbanItems } from '../db/kanbanDeletion';
import { moveCardToBoard } from '../db/cardMove';
import { moveCardInBoard } from '../db/cardDrag';
import {
    repairDataWithLog,
    scanDataIssues,
    scanDataIssuesWithLog,
    type DataIssuesScanLogData,
    type RepairDataLogDetails,
} from '../db/dataRepair';
import {
    recalibrateSessionHours,
    scanSessionHours,
    scanSessionHoursWithEntries,
} from '../db/sessionHours';
import { recordFinishedSession } from '../db/finishedSession';
import {
    applySessionEdits,
    listCardSessions,
    listBoardlessSessions,
    listUnassignedSessions,
} from '../db/sessionEdits';
import type { DeleteKanbanItemsPayload } from '../../shared/kanbanDeletion';
import type { MoveCardPayload } from '../../shared/cardMove';
import type { MoveCardInBoardPayload } from '../../shared/cardDrag';
import type { DataRepairPayload, DataRepairResult } from '../../shared/dataRepair';
import type { RecalibrateSessionHoursOptions } from '../../shared/sessionHours';
import type { FinishedSessionPayload } from '../../shared/finishedSession';
import type {
    SessionEdit,
    CardSessionsQuery,
    BoardlessSessionsQuery,
    UnassignedSessionsQuery,
} from '../../shared/sessionEdits';

/**
 * Only the page loaded into the app window may talk to these channels. The
 * window is never navigated away (`will-navigate` blocks it), so `event.sender`
 * remaining the main window is a strong identity check.
 */
export function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    return !!win && !win.isDestroyed() && event.sender === win.webContents;
}

function assertTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): void {
    if (!isTrustedSender(event)) {
        console.warn('[ipc] blocked a message from an untrusted sender');
        throw new Error('Blocked IPC from an untrusted sender');
    }
}

function runValidators(validators: Validator[], args: unknown[]): void {
    for (const [index, validate] of validators.entries()) {
        validate(args[index], index);
    }
}

/**
 * Makes sure the window is still fully visible after a display-mode size
 * change. The mode handlers only call `setContentSize`, which keeps the
 * top-left corner fixed, so a mini bar parked near the bottom-right corner
 * expands the restored full-size window mostly off-screen (GitHub issue #71).
 * A window that cannot fit the work area at all (e.g. the 1440x960 full size
 * on a small display) is aligned to the work area's top-left corner instead.
 */
function keepWindowOnScreen(): void {
    if (!win || win.isDestroyed()) {
        return;
    }
    const bounds = win.getBounds();
    const { workArea } = screen.getDisplayMatching(bounds);
    const width = Math.min(bounds.width, workArea.width);
    const height = Math.min(bounds.height, workArea.height);
    const x = Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - width));
    const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height));
    if (x !== bounds.x || y !== bounds.y) {
        win.setPosition(x, y);
    }
}

/** Longest block handed to the logger in one line; its detail cap is 8 KiB. */
const LOG_CHUNK_CHARS = 6000;

/**
 * Writes a heading and its detail lines to `data.log`.
 *
 * Splitting keeps each entry below the logger's per-detail cap (8 KiB), which
 * would otherwise cut it silently. One block is one log entry, so even a
 * 500-line import report costs a handful of lines -- far below the per-second
 * cap. The detail lines get the logger's 4-space indent.
 */
function logLineChunks(level: LogLevel, headline: string, lines: string[]): void {
    const chunks: string[] = [];
    let current = '';

    for (const line of lines) {
        if (current && current.length + line.length + 1 > LOG_CHUNK_CHARS) {
            chunks.push(current);
            current = '';
        }
        current = current ? `${current}\n${line}` : line;
    }

    if (current) {
        chunks.push(current);
    }

    if (chunks.length === 0) {
        log('data', level, headline);
        return;
    }

    chunks.forEach((chunk, index) => {
        const part = chunks.length > 1 ? ` (part ${index + 1}/${chunks.length})` : '';
        log('data', level, `${headline}${part}`, chunk);
    });
}

function writeLogGroups(groups: readonly LogGroup[]): void {
    for (const group of groups) {
        const lines =
            group.more > 0 ? [...group.lines, `${group.more} more not shown`] : group.lines;
        logLineChunks('info', group.title, lines);
    }
}

function writeAppHoursScanLog(entries: readonly AppHoursLogEntry[]): void {
    const counts = countAppHoursStates(entries);
    log(
        'data',
        'info',
        `app-hours scan appHoursOver=${counts.over} appHoursUnder=${counts.under} ` +
            `appHoursMissing=${counts.missing}`
    );
    writeLogGroups(buildAppHoursLogGroups(entries, (time) => formatTimestamp(new Date(time))));
}

function writeDataCheckScanLog(logData: DataIssuesScanLogData): void {
    const { source } = logData;
    log(
        'data',
        'info',
        `data check scan detachedCards=${source.detachedCards.length} ` +
            `orphanCards=${source.orphanCards.length} orphanLists=${source.orphanLists.length} ` +
            `deadMoves=${source.deadMoves.length} ` +
            `danglingBoardLists=${countDanglingEntries(source.dangling, 'boardLists')} ` +
            `danglingListCards=${countDanglingEntries(source.dangling, 'listCards')} ` +
            `danglingCardSessions=${countDanglingEntries(source.dangling, 'cardSessions')} ` +
            `invalidBoardFixable=${source.invalidBoardSessions.fixable.length} ` +
            `invalidBoardBlocked=${source.invalidBoardSessions.blocked.length} ` +
            `appHoursOver=${logData.appHoursCounts.over} ` +
            `appHoursUnder=${logData.appHoursCounts.under} ` +
            `appHoursMissing=${logData.appHoursCounts.missing}`
    );
    const ctx: IssueLogContext = {
        formatTime: (time) => formatTimestamp(new Date(time)),
        cardTitleById: (cardId) => logData.cardTitleById.get(cardId),
        sessionById: (sessionId) => logData.sessionById.get(sessionId),
    };
    writeLogGroups(buildIssueLogGroups(source, ctx));
}

function writeDataRepairLog(result: DataRepairResult, details: RepairDataLogDetails): void {
    log(
        'data',
        'info',
        `data check repair removedCards=${result.removedCards.length} ` +
            `removedLists=${result.removedLists.length} removedMoves=${result.removedMoves} ` +
            `repairedRefs=${result.repairedRefs} fixedBoardSessions=${result.fixedBoardSessions}`
    );
    const groups: LogGroup[] = [];
    pushLogGroup(
        groups,
        'removed cards',
        'removedCards',
        details.removedCards,
        (card) => `card=${card._id} title=${JSON.stringify(card.title)}`
    );
    pushLogGroup(
        groups,
        'removed lists',
        'removedLists',
        details.removedLists,
        (list) => `list=${list._id} title=${JSON.stringify(list.title)}`
    );
    pushLogGroup(
        groups,
        'reference owners repaired',
        'repairedRefOwners',
        details.repairedRefOwners,
        (owner) => `kind=${owner.kind} owner=${owner.ownerId} removed=${owner.count}`
    );
    pushLogGroup(
        groups,
        'pomodoros aligned to their board',
        'boardSessionUpdates',
        details.boardSessionUpdates,
        (update) => `session=${update._id} target=${update.boardId}`
    );
    writeLogGroups(groups);
}

/**
 * Writes every finding of a refused import to `data.log`.
 *
 * The dialog shows at most 20 of them; a bug report needs the rest.
 */
function logIssueChunks(
    level: LogLevel,
    headline: string,
    items: { path: string; message: string }[]
): void {
    logLineChunks(
        level,
        headline,
        items.map((item) => (item.path ? `${item.path}: ${item.message}` : item.message))
    );
}

/**
 * Registers a request/response channel. `ipcMain.handle` + `ipcRenderer.invoke`
 * replaced the old token + `event.reply('reply')` protocol: the reply now
 * belongs to the call that made it, and a thrown error rejects the renderer's
 * promise instead of being smuggled through a magic string.
 */
export function handle(
    name: string,
    callback: (...args: any[]) => Promise<void> | any,
    validators: Validator[] = []
) {
    ipcMain.handle(name, async (event, ...args) => {
        assertTrustedSender(event);
        try {
            runValidators(validators, args);
            return await callback(...args);
        } catch (e) {
            logError('app', `ipc: ${name} failed`, e);
            console.error(e);
            throw e;
        }
    });
}

/** One-way commands (`ipcRenderer.send`) get the same sender/argument checks. */
export function handleCommand(
    name: string,
    callback: (...args: any[]) => void,
    validators: Validator[] = []
) {
    ipcMain.on(name, (event, ...args) => {
        if (!isTrustedSender(event)) {
            console.warn('[ipc] blocked a command from an untrusted sender');
            return;
        }
        try {
            runValidators(validators, args);
            callback(...args);
        } catch (e) {
            logError('app', `ipc command: ${name} failed`, e);
            console.error(e);
        }
    });
}

interface PickedImport {
    status: 'ok';
    data: SourceData;
    meta: ExportMeta;
    fileName: string;
    bytes: number;
}

interface PendingMerge {
    token: string;
    local: SourceData;
    external: SourceData;
    meta: ExportMeta;
    fileName: string;
    bytes: number;
}

let pendingMerge: PendingMerge | undefined;

async function pickImportFile(
    operation: 'import' | 'merge'
): Promise<
    | { status: 'cancelled' }
    | { status: 'invalid'; issues: { path: string; message: string }[] }
    | PickedImport
> {
    const selection = await showOpenFileDialog(
        {
            filters: [
                {
                    name: m('native.fileFilter.json'),
                    extensions: ['json'],
                },
                {
                    name: m('native.fileFilter.allFiles'),
                    extensions: ['*'],
                },
            ],
            properties: ['openFile'],
        },
        'import'
    );
    if (selection.canceled || selection.filePaths.length === 0) {
        return { status: 'cancelled' };
    }

    const dataPath = selection.filePaths[0];
    const fileName = path.basename(dataPath);
    const content = await promisify(readFile)(dataPath, { encoding: 'utf-8' });
    const bytes = Buffer.byteLength(content, 'utf-8');

    let parsed: unknown;
    try {
        parsed = JSON.parse(content);
    } catch (e) {
        log(
            'data',
            'warn',
            `${operation} refused (not JSON) file="${fileName}" bytes=${bytes}`,
            (e as Error).message
        );
        return {
            status: 'invalid',
            issues: [
                {
                    path: '',
                    message: m('native.importNotJson', (e as Error).message),
                },
            ],
        };
    }

    const { data: raw, meta } = unwrapImportPayload(parsed);
    const validation = validateSourceData(raw, getMainLanguage());
    if (!validation.ok) {
        logIssueChunks(
            'warn',
            `${operation} refused (validation) file="${fileName}" bytes=${bytes} issues=${validation.total}`,
            validation.recordedIssues
        );
        return { status: 'invalid', issues: validation.issues };
    }

    return { status: 'ok', data: validation.data, meta, fileName, bytes };
}

function logImportCompletion(
    operation: 'import' | 'merge',
    data: SourceData,
    rehomed: { cardId: string; listId: string }[],
    fileName: string,
    bytes: number
) {
    const summary = analyzeImport(data, rehomed);
    const { counts } = summary;
    const stats = [
        `records=${data.records.length}`,
        `move=${data.move.length}`,
        `cards=${Object.keys(data.cards).length}`,
        `lists=${Object.keys(data.lists).length}`,
        `boards=${Object.keys(data.boards).length}`,
        `detachedCards=${counts.detachedCards}`,
        `orphanCards=${counts.orphanCards}`,
        `orphanLists=${counts.orphanLists}`,
        `deadMoves=${counts.deadMoves}`,
        `danglingBoardLists=${counts.danglingBoardLists}`,
        `danglingListCards=${counts.danglingListCards}`,
        `danglingCardSessions=${counts.danglingCardSessions}`,
        `boardless=${counts.boardless}`,
        `unassigned=${counts.unassigned}`,
        `invalidBoardFixable=${counts.invalidBoardFixable}`,
        `invalidBoardBlocked=${counts.invalidBoardBlocked}`,
        `appHoursOver=${counts.appHoursOver} appHoursUnder=${counts.appHoursUnder} ` +
            `appHoursMissing=${counts.appHoursMissing}`,
        `rehomed=${counts.rehomed}`,
    ].join(' ');
    log('data', 'info', `${operation} completed file="${fileName}" bytes=${bytes} ${stats}`);
    writeLogGroups(buildImportLogGroups(data, rehomed, (time) => formatTimestamp(new Date(time))));
    return summary;
}

export function initialize() {
    pendingMerge = undefined;
    initializeDbIpc(isTrustedSender);
    handle(IpcEventName.ActiveWin, activeWin);
    handle(
        IpcEventName.FocusOnWindow,
        (revealFromTray = false) => {
            // A window in the tray stays there unless the caller says the
            // reveal is intended (the "open the window when a session ends"
            // setting). The renderer's `inTray` copy can lag one push behind,
            // and "do not pull the window back" must not depend on it.
            if (!revealFromTray && isWindowInTray()) {
                return;
            }

            revealWindow();
        },
        [(value) => assertOptionalBoolean(value, 'reveal from tray')]
    );
    /**
     * A feedback surface could not show itself in the current window shape.
     *
     * The renderer decides what it needs (`attention.ts`) because only it
     * knows the store flags; this side only moves the window. `revealWindow`
     * also clears the tray state, which the pages read for their unload grace
     * -- showing the window without that would leave them behaving as if they
     * were still hidden.
     */
    handle(
        IpcEventName.ShowWindowForAttention,
        (action) => {
            if (!win) {
                return;
            }

            revealWindow();
            if (action === 'normal') {
                win.setContentSize(1440, 960);
                keepWindowOnScreen();
            }
        },
        [(value) => assertOneOf(value, 'attention action', ['normal', 'focus'] as const)]
    );
    handleCommand(IpcEventName.OpenExternal, (url: string) => openExternalUrl(url), [
        (value) => assertOpenExternalUrl(value),
    ]);
    handleCommand(
        IpcEventName.SetNativeTheme,
        (source: NativeThemeSource) => {
            nativeTheme.themeSource = source;
        },
        [(value) => assertOneOf(value, 'theme source', ['light', 'dark', 'system'] as const)]
    );
    /**
     * The renderer is the single source of the language switch. Rebuilding the
     * tray here (rather than waiting for the next `SetTrayMenu`) keeps the
     * dynamic entries and the `Open` / `Quit` entries in the same language even
     * when the two messages arrive in either order.
     */
    handleCommand(
        IpcEventName.SetLanguage,
        (language: Language) => {
            setMainLanguage(language);
            if (win && !win.isDestroyed()) {
                win.setTitle(m('app.title'));
            }
            rebuildTrayMenu();
        },
        [(value) => assertOneOf(value, 'language', ['en', 'zh'] as const)]
    );
    handle(IpcEventName.SaveScreenshot, (dataUrl: string) => saveScreenshot(dataUrl), [
        (value) => assertScreenshotDataUrl(value),
    ]);
    handle(IpcEventName.DeleteScreenshots, (paths: string[]) => deleteScreenshots(paths), [
        (value) => assertScreenshotPaths(value),
    ]);
    handle(IpcEventName.ClearUserFiles, async () => {
        await clearUserFiles();
        // The database tables are cleared from the renderer, so this is the
        // only trace of the deletion on the main-process side -- and the last
        // step of the flow, which makes it a good "deletion completed" mark.
        log('data', 'info', 'all user data cleared');
    });
    handle(IpcEventName.OpenDataDir, () => openDataDir());
    handle(IpcEventName.OpenLogDir, () => openLogDir());
    handle(IpcEventName.LogInfo, () => ({
        dir: getLogDir(),
        sessionId: getSessionId(),
    }));

    /**
     * Crash report from the renderer. It is written before the window is
     * restored (a restore can throw) and it is the only writer that ignores the
     * configured log level -- a crash at `error` level would otherwise leave
     * nothing behind.
     */
    handleCommand(
        IpcEventName.ReportError,
        (payload: RendererErrorPayload) => {
            // The line's own timestamp is the time the report reached the main
            // process; the renderer's ISO timestamp is deliberately not printed
            // next to it, so a line never mixes two time zones.
            const where = [
                payload.href,
                payload.tab === undefined ? undefined : `tab=${payload.tab}`,
            ]
                .filter(Boolean)
                .join(' ');
            const detail = [payload.stack, payload.componentStack]
                .filter(Boolean)
                .join('\n--- component stack ---\n');
            // The renderer aggregates a repeating failure, so the line has to
            // say how many occurrences it stands for -- otherwise a burst that
            // was folded into one line looks like a single crash.
            const occurrences =
                payload.count !== undefined && payload.count > 1 ? ` (x${payload.count})` : '';

            log(
                'crash',
                'error',
                `renderer ${payload.kind}${payload.scope ? ` (${payload.scope})` : ''}: ${
                    payload.message
                }${occurrences} [${where}]`,
                detail || undefined
            );

            // The window is deliberately left alone here: the renderer decides
            // whether this failure needs the window back (`attention.ts`), and
            // a nested boundary's notice has to obey the same table as every
            // other feedback surface.
        },
        [(value) => assertRendererErrorPayload(value)]
    );

    /**
     * A renderer-side data failure (e.g. a finished pomodoro that never reached
     * `recordFinishedSession`). It goes to `data.log`, next to the import and
     * delete records, and deliberately does not touch the window: the session
     * was lost, but the app is still usable and the user is already being told
     * through the feedback layer.
     */
    handleCommand(
        IpcEventName.ReportDataFailure,
        (payload: RendererDataFailurePayload) => {
            const occurrences =
                payload.count !== undefined && payload.count > 1 ? ` (x${payload.count})` : '';
            const context = payload.context === undefined ? '' : ` [${payload.context}]`;
            log(
                'data',
                'error',
                `renderer ${payload.scope}: ${payload.message}${occurrences}${context}`,
                payload.stack
            );
        },
        [(value) => assertRendererDataFailurePayload(value)]
    );

    handleCommand(IpcEventName.SetLogLevel, (level: LogLevel) => configureLogging({ level }), [
        (value) => assertOneOf(value, 'log level', LOG_LEVELS),
    ]);
    /**
     * The renderer owns the timer actions, but the native tray menu lives in
     * the main process. Only serializable entries cross this boundary; a click
     * is sent back as `TrayEventName.Action`, see `init.ts setMenuItems`.
     */
    handle(
        IpcEventName.SetTrayMenu,
        (items: TrayMenuItem[]) => {
            setMenuItems(items);
        },
        [(value) => assertTrayMenuItems(value)]
    );
    /**
     * Hover text for the tray icon, which screen readers also announce as its
     * name. The renderer owns the timer state and the active language, so it
     * sends the finished string; the length cap rejects anything longer than a
     * tooltip should ever be.
     */
    handleCommand(IpcEventName.SetTrayTooltip, setTrayTooltip, [
        (value) => assertTrayTooltip(value),
    ]);
    /**
     * `desktopCapturer` and `screen` are main-process only since Electron 17,
     * so the renderer asks here for the capture source of the display that
     * currently hosts its window.
     *
     * The window bounds are read here, not supplied by the renderer: they used
     * to come from `@electron/remote.getCurrentWindow()` in `screenshot.ts`.
     * Only the string fields are returned: `DesktopCapturerSource.thumbnail` is
     * a `NativeImage`, which the IPC structured clone cannot serialize.
     */
    handle(IpcEventName.DesktopSource, async (): Promise<DesktopSourceInfo | undefined> => {
        if (!win || win.isDestroyed()) {
            return undefined;
        }

        const display = screen.getDisplayMatching(win.getBounds());

        const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 0, height: 0 },
        });

        const source = sources.find((s) => `${s.display_id}` === `${display.id}`);
        return source ? { id: source.id, display_id: source.display_id } : undefined;
    });
    handle(
        IpcEventName.Notify,
        (title: string, body: string) => {
            const notification = new Notification({
                title,
                body,
                // The renderer no longer knows a filesystem path; the main
                // process owns the app icon and resolves it from its own
                // bundle. 128px rather than the 32px tray icon: Windows draws
                // the toast icon at 48px and scales it up on high-DPI
                // displays, which made the small one look blurred.
                icon: nativeImage.createFromPath(path.join(__dirname, notifyIcon)),
            });
            notification.show();
        },
        [
            (value) => assertString(value, 'notification title', 200),
            (value) => assertString(value, 'notification body', 2000),
        ]
    );
    handle(IpcEventName.OpenDevTools, () => {
        if (!win) return;
        win.webContents.openDevTools({ activate: true, mode: 'detach' });
    });
    handle(
        IpcEventName.MinimizeWindow,
        (on) => {
            if (!win) return;
            // The switch resizes the window programmatically; without this the
            // corners would square on the switch and pop back 120 ms later --
            // a visible jump (see `suppressResizingNotification`).
            suppressResizingNotification();
            win.setAlwaysOnTop(on);
            // Through init.ts' wrapper so close-to-tray can restore the state
            // the window was closed with (see `forcedSkipTaskbar`).
            setSkipTaskbar(on);
            if (on) {
                // Mini bar: content must be exactly the two-row MiniLogger size
                // (90px; Application.tsx hides the tab navigation while
                // minimized so no extra chrome remains). setContentSize keeps
                // the semantics identical to `useContentSize: true` at
                // construction -- setBounds() would set the outer frame instead
                // and shrink the content by the title bar and Windows invisible
                // resize borders.
                win.setContentSize(200, 90);
            } else {
                win.setContentSize(1440, 960);
            }
            keepWindowOnScreen();
        },
        [(value) => assertBoolean(value, 'minimized')]
    );
    handle(
        IpcEventName.CompactWindow,
        (on, alwaysOnTop = true) => {
            if (!win) return;
            // Same programmatic-resize suppression as `MinimizeWindow`.
            suppressResizingNotification();
            win.setAlwaysOnTop(on && alwaysOnTop);
            if (on) {
                win.setContentSize(370, 490);
            } else {
                win.setContentSize(1440, 960);
            }
            keepWindowOnScreen();
        },
        [
            (value) => assertBoolean(value, 'compact'),
            (value) => assertOptionalBoolean(value, 'alwaysOnTop'),
        ]
    );
    // Caption buttons for the frameless window (drawn by WindowControls.tsx).
    handle(
        IpcEventName.WindowAction,
        (action: WindowAction) => {
            if (!win) return;
            if (action === 'minimize') {
                win.minimize();
            } else if (action === 'maximize') {
                // Either direction of the toggle is a one-shot programmatic
                // resize; the same jump applies (see `MinimizeWindow`).
                suppressResizingNotification();
                if (win.isMaximized()) {
                    win.unmaximize();
                } else {
                    win.maximize();
                }
            } else if (action === 'close') {
                // init.ts installs a close handler that sends the window to
                // the tray (minimized on Windows, see `closeToTray`).
                win.close();
            }
        },
        [(value) => assertOneOf(value, 'window action', ['minimize', 'maximize', 'close'] as const)]
    );
    /**
     * The maximized title bar drives its own gesture and reports only its two
     * ends here; see `WindowDragPhase` for why the native drag region cannot
     * cover that case. The move runs in the main process (`windowDrag.ts`),
     * where the cursor can be read and the window moved without a round trip
     * per frame.
     */
    handle(
        IpcEventName.WindowDrag,
        (phase: WindowDragPhase) => {
            if (!win) return;
            if (phase === 'end') {
                stopWindowDrag();
            } else {
                startWindowDrag(win);
            }
        },
        [(value) => assertOneOf(value, 'window drag phase', ['start', 'end'] as const)]
    );
    // Asked once by the renderer when it mounts: the pushed
    // `WindowEventName.MaximizedChanged` events only report changes, and a
    // reload would otherwise have to wait for the next one to match the icon.
    // `inTray` is the state `closeToTray` / `revealWindow` settle, NOT a
    // window-state query: a plain minimize leaves the window off screen too,
    // but the pages must keep behaving as they do on screen (see
    // `isWindowInTray`).
    handle(IpcEventName.WindowState, () => ({
        maximized: win ? win.isMaximized() : false,
        inTray: isWindowInTray(),
    }));
    handle(
        IpcEventName.OpenAtLogin,
        (on) => {
            if (on) {
                // Electron 44 removed openAsHidden (it only worked on macOS 12);
                // login launches now use the platform default visibility.
                app.setLoginItemSettings({
                    openAtLogin: true,
                });
            } else {
                app.setLoginItemSettings({
                    openAtLogin: false,
                });
            }
        },
        [(value) => assertBoolean(value, 'openAtLogin')]
    );
    handle(IpcEventName.ExportData, async (): Promise<ExportResult> => {
        const now = new Date();
        const path = await dialog.showSaveDialog({
            // The stamp is in the file name, not only in the file: two exports
            // an hour apart are then two files instead of one being silently
            // overwritten, and a user can tell which backup is current without
            // opening anything.
            defaultPath: buildExportFileName(now),
            filters: [
                {
                    name: m('native.fileFilter.json'),
                    extensions: ['json'],
                },
                {
                    name: m('native.fileFilter.allFiles'),
                    extensions: ['*'],
                },
            ],
        });
        if (path.canceled || !path.filePath) {
            return { status: 'cancelled' };
        }

        const data = await readAllData();
        const payload = buildExportPayload(data, now);
        // No pretty-printing: this stringify runs on the main process's single
        // thread, and the two-space layout inflates the JSON ~30% -- seconds of
        // block on a large library for indentation nobody parses.
        await promisify(writeFile)(path.filePath, JSON.stringify(payload), {
            encoding: 'utf-8',
        });
        return {
            status: 'written',
            filePath: path.filePath,
            meta: { exportedAt: payload.exportedAt, exportedAtText: payload.exportedAtText },
        };
    });

    handle(IpcEventName.ImportData, async (): Promise<ImportResult> => {
        const picked = await pickImportFile('import');
        if (picked.status !== 'ok') {
            return picked;
        }

        // Read once: this snapshot is the pre-replace backup writeAllFile writes.
        const source = await readAllData();
        await writeAllFile(picked.data, source);

        const summary = logImportCompletion(
            'import',
            picked.data,
            [],
            picked.fileName,
            picked.bytes
        );
        return { status: 'imported', summary, meta: picked.meta };
    });

    handle(IpcEventName.PreviewMergeData, async (): Promise<PreviewMergeResult> => {
        const picked = await pickImportFile('merge');
        if (picked.status !== 'ok') {
            return picked;
        }
        const source = await readAllData();
        const preview = await sendWorkerMessage({
            type: WorkerMessageType.PreviewMerge,
            payload: { local: source, external: picked.data },
        });
        const token = randomUUID();
        pendingMerge = {
            token,
            local: source,
            external: picked.data,
            meta: picked.meta,
            fileName: picked.fileName,
            bytes: picked.bytes,
        };
        return {
            status: 'ready',
            token,
            preview: preview.payload.preview,
            meta: picked.meta,
        };
    });

    handle(
        IpcEventName.ApplyMergeData,
        async (payload: ApplyMergePayload): Promise<ImportResult> => {
            if (!pendingMerge || pendingMerge.token !== payload.token) {
                throw new Error('Merge preview expired; choose the file again');
            }
            const pending = pendingMerge;
            const merged = await sendWorkerMessage({
                type: WorkerMessageType.ApplyMerge,
                payload: {
                    local: pending.local,
                    external: pending.external,
                    choices: payload.choices,
                },
            });
            await writeAllFile(merged.payload.merged, pending.local);
            const summary = logImportCompletion(
                'merge',
                merged.payload.merged,
                merged.payload.rehomed ?? [],
                pending.fileName,
                pending.bytes
            );
            pendingMerge = undefined;
            return { status: 'imported', summary, meta: pending.meta };
        },
        [assertApplyMergePayload]
    );

    handle(
        IpcEventName.CancelMergeData,
        async (payload: CancelMergePayload) => {
            if (pendingMerge?.token === payload.token) {
                pendingMerge = undefined;
            }
        },
        [assertCancelMergePayload]
    );
    handle(
        IpcEventName.DeleteKanbanItems,
        (payload: DeleteKanbanItemsPayload) => deleteKanbanItems(payload),
        [assertDeleteKanbanItemsPayload]
    );
    handle(IpcEventName.ApplySessionEdits, (edits: SessionEdit[]) => applySessionEdits(edits), [
        assertSessionEdits,
    ]);
    handle(
        IpcEventName.ListUnassignedSessions,
        (query: UnassignedSessionsQuery) => listUnassignedSessions(query),
        [assertUnassignedSessionsQuery]
    );
    handle(IpcEventName.ListCardSessions, (query: CardSessionsQuery) => listCardSessions(query), [
        assertCardSessionsQuery,
    ]);
    handle(
        IpcEventName.ListBoardlessSessions,
        (query: BoardlessSessionsQuery) => listBoardlessSessions(query),
        [assertBoardlessSessionsQuery]
    );
    handle(IpcEventName.MoveCardToBoard, (payload: MoveCardPayload) => moveCardToBoard(payload), [
        assertMoveCardPayload,
    ]);
    handle(
        IpcEventName.MoveCardInBoard,
        (payload: MoveCardInBoardPayload) => moveCardInBoard(payload),
        [assertMoveCardInBoardPayload]
    );
    const assertOptionalLogScan: Validator = (value) => {
        assertOptionalBoolean(value, 'logScan');
    };
    handle(
        IpcEventName.ScanDataIssues,
        async (logScan?: boolean) => {
            if (logScan === true) {
                const scan = await scanDataIssuesWithLog();
                if (scan.log !== undefined) {
                    writeDataCheckScanLog(scan.log);
                    writeAppHoursScanLog(scan.log.appHoursEntries);
                }
                return scan.report;
            }
            return scanDataIssues();
        },
        [assertOptionalLogScan]
    );
    handle(
        IpcEventName.RepairData,
        async (payload: DataRepairPayload) => {
            const { result, details } = await repairDataWithLog(payload);
            writeDataRepairLog(result, details);
            return result;
        },
        [assertDataRepairPayload]
    );
    handle(
        IpcEventName.ScanSessionHours,
        async (logScan?: boolean) => {
            if (logScan !== true) {
                return scanSessionHours();
            }
            const scan = await scanSessionHoursWithEntries();
            writeAppHoursScanLog(scan.entries);
            return scan.report;
        },
        [assertOptionalLogScan]
    );
    handle(
        IpcEventName.RecalibrateSessionHours,
        (options: RecalibrateSessionHoursOptions) => recalibrateSessionHours(options),
        [assertRecalibrateSessionHours]
    );
    handle(
        IpcEventName.RecordFinishedSession,
        (payload: FinishedSessionPayload) => recordFinishedSession(payload),
        [assertFinishedSessionPayload]
    );
    handle(IpcEventName.SelectWallpaper, async (): Promise<string | undefined> => {
        const result = await showOpenFileDialog(
            {
                properties: ['openFile'],
                filters: [
                    {
                        name: m('native.fileFilter.images'),
                        extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'],
                    },
                ],
            },
            'wallpaper'
        );
        if (result.canceled || result.filePaths.length === 0) {
            return undefined;
        }
        const filePath = result.filePaths[0];
        return filePath;
    });
    /**
     * The reminder sounds are used in place: the chosen file is never copied,
     * so the renderer stores this path and plays it through the `sound://`
     * protocol (see `init.ts`). The dialog filter is the only format check --
     * a file Chromium cannot decode falls back to the bundled chime at play
     * time (`renderer/sound.ts`).
     */
    handle(IpcEventName.SelectSound, async (): Promise<string | undefined> => {
        const result = await showOpenFileDialog(
            {
                properties: ['openFile'],
                filters: [
                    {
                        name: m('native.fileFilter.audio'),
                        extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'],
                    },
                ],
            },
            'sound'
        );
        if (result.canceled || result.filePaths.length === 0) {
            return undefined;
        }
        return result.filePaths[0];
    });
}
