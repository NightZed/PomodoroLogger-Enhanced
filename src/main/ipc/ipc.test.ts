jest.mock('electron', () => ({
    ipcMain: {
        handle: jest.fn(),
        on: jest.fn(),
    },
    dialog: {
        showSaveDialog: jest.fn(),
        showOpenDialog: jest.fn(),
    },
    app: {
        setLoginItemSettings: jest.fn(),
    },
    nativeImage: { createFromPath: jest.fn(() => 'icon') },
    Notification: jest.fn().mockImplementation(() => ({ show: jest.fn() })),
    desktopCapturer: { getSources: jest.fn() },
    nativeTheme: { themeSource: '' },
    screen: { getDisplayMatching: jest.fn() },
}));

jest.mock('../init', () => ({
    win: undefined,
    isWindowInTray: jest.fn(() => false),
    revealWindow: jest.fn(),
    setMenuItems: jest.fn(),
    setSkipTaskbar: jest.fn(),
    setTrayTooltip: jest.fn(),
    suppressResizingNotification: jest.fn(),
}));

jest.mock('../log', () => ({
    log: jest.fn(),
    logError: jest.fn(),
    configureLogging: jest.fn(),
    getLogDir: () => '/tmp/logs',
    getSessionId: () => 'sid123',
    // Import detail lines carry local wall-clock times; the format itself is
    // covered by `log.test.ts`, so a stable ISO string is enough here.
    formatTimestamp: (date: Date) => date.toISOString(),
}));

jest.mock('../db/ipc', () => ({ initializeDbIpc: jest.fn() }));
jest.mock('../io/read', () => ({ readAllData: jest.fn() }));
jest.mock('../io/write', () => ({ writeAllFile: jest.fn() }));
jest.mock('../worker/fork', () => ({ sendWorkerMessage: jest.fn() }));
jest.mock('../activeWin', () => ({ activeWin: jest.fn() }));
jest.mock('./windowDrag', () => ({ startWindowDrag: jest.fn(), stopWindowDrag: jest.fn() }));
jest.mock('../userFiles', () => ({
    clearUserFiles: jest.fn(),
    deleteScreenshots: jest.fn(),
    saveScreenshot: jest.fn(),
}));
jest.mock('../openExternal', () => ({ openExternalUrl: jest.fn() }));
jest.mock('../openDataDir', () => ({ openDataDir: jest.fn() }));

import { app, desktopCapturer, dialog, screen } from 'electron';
import { readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { initialize, handleCommand, isTrustedSender } from './ipc';
import {
    isWindowInTray,
    revealWindow,
    setSkipTaskbar,
    suppressResizingNotification,
} from '../init';
import { clearUserFiles, saveScreenshot } from '../userFiles';
import { startWindowDrag, stopWindowDrag } from './windowDrag';
import { readAllData } from '../io/read';
import { writeAllFile } from '../io/write';
import { DBs, loadDBs, runInTransaction } from '../db/index';
import { sendWorkerMessage } from '../worker/fork';
import { configureLogging, log } from '../log';

const init = require('../init');
const handleMock = () => (require('electron').ipcMain.handle as jest.Mock).mock.calls;
const onMock = () => (require('electron').ipcMain.on as jest.Mock).mock.calls;

const webContents = { id: 'trusted' };
const sender = webContents;
const trustedEvent = { sender } as any;
const untrustedEvent = { sender: { id: 'other' } } as any;
const mockWin = {
    webContents,
    isDestroyed: jest.fn(() => false),
    isMaximized: jest.fn(() => false),
    getBounds: jest.fn(() => ({ x: 0, y: 0, width: 100, height: 100 })),
    setAlwaysOnTop: jest.fn(),
    setContentSize: jest.fn(),
    setPosition: jest.fn(),
    minimize: jest.fn(),
    maximize: jest.fn(),
    unmaximize: jest.fn(),
    close: jest.fn(),
};

let handlers: Record<string, (...args: any[]) => any>;
let commands: Record<string, (...args: any[]) => any>;

function setup() {
    initialize();
    handlers = Object.fromEntries(
        handleMock().map(([name, callback]: [string, (...args: any[]) => any]) => [name, callback])
    );
    commands = Object.fromEntries(
        onMock().map(([name, callback]: [string, (...args: any[]) => any]) => [name, callback])
    );
}

describe('main/ipc', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        init.win = mockWin;
        mockWin.webContents = webContents;
        mockWin.isDestroyed.mockReturnValue(false);
        mockWin.isMaximized.mockReturnValue(false);
        // Display-mode handlers run the on-screen clamp; this default work
        // area keeps the stock bounds ({0,0,100,100}) in range so the clamp
        // stays a no-op unless a test pins its own display geometry.
        (screen.getDisplayMatching as jest.Mock).mockReturnValue({
            workArea: { x: 0, y: 0, width: 1920, height: 1040 },
        });
        (app.setLoginItemSettings as jest.Mock).mockClear();
        setup();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('only trusts the main window webContents while it is alive', () => {
        expect(isTrustedSender(trustedEvent)).toBe(true);
        expect(isTrustedSender(untrustedEvent)).toBe(false);

        mockWin.isDestroyed.mockReturnValue(true);
        expect(isTrustedSender(trustedEvent)).toBe(false);

        init.win = undefined;
        expect(isTrustedSender(trustedEvent)).toBe(false);
    });

    describe('window attention', () => {
        it('resizes the window to the normal size for a dialog', async () => {
            await handlers['showWindowForAttention'](trustedEvent, 'normal');

            expect(revealWindow).toHaveBeenCalled();
            expect(mockWin.setContentSize).toHaveBeenCalledWith(1440, 960);
        });

        it('keeps the size when it only brings the window forward', async () => {
            await handlers['showWindowForAttention'](trustedEvent, 'focus');

            expect(revealWindow).toHaveBeenCalled();
            // A compact or user-sized window was closed with its own
            // dimensions; bringing it back must not resize it.
            expect(mockWin.setContentSize).not.toHaveBeenCalled();
        });

        it('leaves a tray window alone unless the reveal is intended', async () => {
            (isWindowInTray as jest.Mock).mockReturnValue(true);

            await handlers['focusOnWindow'](trustedEvent, false);
            expect(revealWindow).not.toHaveBeenCalled();

            await handlers['focusOnWindow'](trustedEvent, true);
            expect(revealWindow).toHaveBeenCalled();

            (isWindowInTray as jest.Mock).mockReturnValue(false);
        });
    });

    it('rejects request channels for untrusted senders', async () => {
        const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        await expect(handlers['activeWin'](untrustedEvent)).rejects.toThrow(
            'Blocked IPC from an untrusted sender'
        );
        expect(consoleWarn).toHaveBeenCalledWith(
            '[ipc] blocked a message from an untrusted sender'
        );
    });

    it('drops one-way commands from untrusted senders', () => {
        const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        commands['openExternal'](untrustedEvent, 'https://example.com');

        expect(consoleWarn).toHaveBeenCalledWith(
            '[ipc] blocked a command from an untrusted sender'
        );
    });

    it('validates arguments before invoking the handler', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        await expect(handlers['saveScreenshot'](trustedEvent, 'not-a-data-url')).rejects.toThrow(
            TypeError
        );
        expect(saveScreenshot).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalled();
    });

    it('forwards valid arguments and returns the handler result', async () => {
        (saveScreenshot as jest.Mock).mockResolvedValue('/tmp/shot.jpg');
        const dataUrl = 'data:image/jpeg;base64,AA==';

        await expect(handlers['saveScreenshot'](trustedEvent, dataUrl)).resolves.toBe(
            '/tmp/shot.jpg'
        );
        expect(saveScreenshot).toHaveBeenCalledWith(dataUrl);
    });

    it('toggles window size and taskbar state for the mini bar', async () => {
        await handlers['minimizeWindow'](trustedEvent, true);

        expect(mockWin.setAlwaysOnTop).toHaveBeenCalledWith(true);
        expect(setSkipTaskbar).toHaveBeenCalledWith(true);
        expect(mockWin.setContentSize).toHaveBeenCalledWith(200, 90);
        // A programmatic resize would otherwise square the corners on the
        // switch and pop them back 120 ms later -- a visible jump.
        expect(suppressResizingNotification).toHaveBeenCalled();

        await handlers['minimizeWindow'](trustedEvent, false);
        expect(mockWin.setContentSize).toHaveBeenLastCalledWith(1440, 960);
    });

    describe('keeps the switched window inside the display work area', () => {
        // Regression: GitHub issue #71 -- a mini bar parked near the
        // bottom-right corner expanded the restored full-size window mostly
        // off-screen, because setContentSize keeps the top-left corner fixed.
        // Each case pins its own display geometry and window bounds; the
        // outer beforeEach restores an in-range default for other describes.
        function onDisplay(workArea: { x: number; y: number; width: number; height: number }) {
            (screen.getDisplayMatching as jest.Mock).mockReturnValue({ workArea });
        }

        it('picks the full-size window back into the work area after mini mode', async () => {
            // Mini bar parked in the bottom-right corner: expanding in place
            // would hang most of the 1440x960 window off the screen.
            onDisplay({ x: 0, y: 0, width: 1920, height: 1040 });
            mockWin.getBounds.mockReturnValue({ x: 1720, y: 902, width: 1440, height: 960 });

            await handlers['minimizeWindow'](trustedEvent, false);

            expect(mockWin.setPosition).toHaveBeenCalledWith(480, 80);
        });

        it('leaves a window that already fits the work area where it is', async () => {
            onDisplay({ x: 0, y: 0, width: 1920, height: 1040 });
            mockWin.getBounds.mockReturnValue({ x: 240, y: 40, width: 1440, height: 960 });

            await handlers['compactWindow'](trustedEvent, false);

            expect(mockWin.setPosition).not.toHaveBeenCalled();
        });

        it('aligns a window that cannot fit the work area to its top-left corner', async () => {
            // The 1440x960 full size does not fit a small laptop panel at all.
            onDisplay({ x: 0, y: 0, width: 1366, height: 768 });
            mockWin.getBounds.mockReturnValue({ x: 300, y: 200, width: 1440, height: 960 });

            await handlers['minimizeWindow'](trustedEvent, false);

            expect(mockWin.setPosition).toHaveBeenCalledWith(0, 0);
        });

        it('clamps against a second monitor whose work area is offset', async () => {
            onDisplay({ x: 1920, y: 0, width: 1920, height: 1040 });
            mockWin.getBounds.mockReturnValue({ x: 3550, y: 100, width: 370, height: 490 });

            await handlers['compactWindow'](trustedEvent, false);

            expect(mockWin.setPosition).toHaveBeenCalledWith(3470, 100);
        });
    });

    it('handles the caption window actions', async () => {
        await handlers['windowAction'](trustedEvent, 'minimize');
        expect(mockWin.minimize).toHaveBeenCalled();
        // Minimizing does not resize, so the corners must not be suppressed.
        expect(suppressResizingNotification).not.toHaveBeenCalled();

        await handlers['windowAction'](trustedEvent, 'maximize');
        expect(mockWin.maximize).toHaveBeenCalled();
        expect(suppressResizingNotification).toHaveBeenCalled();

        mockWin.isMaximized.mockReturnValue(true);
        await handlers['windowAction'](trustedEvent, 'maximize');
        expect(mockWin.unmaximize).toHaveBeenCalled();

        await handlers['windowAction'](trustedEvent, 'close');
        expect(mockWin.close).toHaveBeenCalled();
    });

    it('starts and stops the maximized title bar drag', async () => {
        await handlers['windowDrag'](trustedEvent, 'start');
        expect(startWindowDrag).toHaveBeenCalledWith(mockWin);

        await handlers['windowDrag'](trustedEvent, 'end');
        expect(stopWindowDrag).toHaveBeenCalled();
    });

    it('returns the capture source belonging to the display that hosts the window', async () => {
        (screen.getDisplayMatching as jest.Mock).mockReturnValue({ id: 7 });
        (desktopCapturer.getSources as jest.Mock).mockResolvedValue([
            { id: 'other', display_id: '3' },
            { id: 'screen:7:0', display_id: 7 },
        ]);

        await expect(handlers['desktopSource'](trustedEvent)).resolves.toEqual({
            id: 'screen:7:0',
            display_id: 7,
        });

        (desktopCapturer.getSources as jest.Mock).mockResolvedValue([]);
        await expect(handlers['desktopSource'](trustedEvent)).resolves.toBeUndefined();
    });

    it('reports the current window state when asked', async () => {
        await expect(handlers['windowState'](trustedEvent)).resolves.toEqual({
            maximized: false,
            // Only `closeToTray` / `revealWindow` settle this; a plain
            // minimize does not count (see `isWindowInTray`).
            inTray: false,
        });
        mockWin.isMaximized.mockReturnValue(true);
        await expect(handlers['windowState'](trustedEvent)).resolves.toEqual({
            maximized: true,
            inTray: false,
        });
    });

    it('registers the login item with the requested visibility', async () => {
        await handlers['openAtLogin'](trustedEvent, true);
        expect(app.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: true });

        await handlers['openAtLogin'](trustedEvent, false);
        expect(app.setLoginItemSettings).toHaveBeenLastCalledWith({ openAtLogin: false });
    });

    it('registers commands with the same sender guard', () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        const callback = jest.fn();

        handleCommand('test-command', callback, [
            (value) => {
                if (value !== 'ok') {
                    throw new TypeError('bad value');
                }
            },
        ]);
        const channel = onMock().find(([name]: [string]) => name === 'test-command')![1];

        channel(trustedEvent, 'ok');
        expect(callback).toHaveBeenCalledWith('ok');

        channel(trustedEvent, 'bad');
        expect(callback).toHaveBeenCalledTimes(1);
        expect(consoleError).toHaveBeenCalled();
    });

    describe('crash reports and logging', () => {
        const payload = {
            kind: 'react' as const,
            message: 'boom',
            timestamp: '2026-01-01T00:00:00.000Z',
            href: 'file:///app/index.html',
        };

        function report(value: unknown) {
            commands['reportError'](trustedEvent, value);
        }

        it('writes the report to crash.log without touching the window', () => {
            report({ ...payload, scope: 'timer', stack: 'Error: boom\n    at x', tab: 'timer' });

            expect(log).toHaveBeenCalledTimes(1);
            const [scope, level, message] = (log as jest.Mock).mock.calls[0];
            expect(scope).toBe('crash');
            expect(level).toBe('error');
            expect(message).toContain('renderer react (timer): boom');
            expect(message).toContain('tab=timer');
            // Whether the window has to come back depends on the window mode,
            // which only the renderer knows (`attention.ts`).
            expect(init.revealWindow).not.toHaveBeenCalled();
        });

        it('prints how many occurrences an aggregated report stands for', () => {
            report({ ...payload, count: 7 });

            const [, , message] = (log as jest.Mock).mock.calls[0];
            // The renderer folds a repeating failure into one line per minute,
            // so the line has to carry the number it hides.
            expect(message).toContain('renderer react: boom (x7)');
        });

        it('refuses an oversized or malformed report without writing anything', () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

            report({ ...payload, message: 'x'.repeat(4097) });
            report({ ...payload, kind: 'not-a-kind' });
            report({ ...payload, stack: 42 });
            report({ ...payload, count: 0 });

            expect(log).not.toHaveBeenCalled();
            expect(init.revealWindow).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalled();
        });

        it('drops a report from an untrusted sender', () => {
            const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

            commands['reportError'](untrustedEvent, payload);

            expect(log).not.toHaveBeenCalled();
            expect(consoleWarn).toHaveBeenCalledWith(
                '[ipc] blocked a command from an untrusted sender'
            );
        });

        it('applies a new log level immediately and rejects an unknown one', () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

            commands['setLogLevel'](trustedEvent, 'debug');
            expect(configureLogging).toHaveBeenCalledWith({ level: 'debug' });

            commands['setLogLevel'](trustedEvent, 'verbose');
            expect(configureLogging).toHaveBeenCalledTimes(1);
            expect(consoleError).toHaveBeenCalled();
        });

        it('exposes the log folder and session id to the renderer', async () => {
            await expect(handlers['logInfo'](trustedEvent)).resolves.toEqual({
                dir: '/tmp/logs',
                sessionId: 'sid123',
            });
        });
    });

    describe('data failure reports', () => {
        const payload = {
            scope: 'timer.finished-session',
            message: 'An object could not be cloned.',
            timestamp: '2026-01-01T00:00:00.000Z',
            context: '_id=s1 boardId=b1 cardIdType=object',
            count: 2,
        };

        function report(value: unknown) {
            commands['reportDataFailure'](trustedEvent, value);
        }

        it('writes the lost record to data.log without touching the window', () => {
            report({ ...payload, stack: 'Error: boom\n    at x' });

            expect(log).toHaveBeenCalledTimes(1);
            const [scope, level, message, detail] = (log as jest.Mock).mock.calls[0];
            expect(scope).toBe('data');
            expect(level).toBe('error');
            expect(message).toContain(
                'renderer timer.finished-session: An object could not be cloned. (x2)'
            );
            expect(message).toContain('[_id=s1 boardId=b1 cardIdType=object]');
            expect(detail).toBe('Error: boom\n    at x');
            // The session is lost, but the app still works: no error page.
            expect(init.revealWindow).not.toHaveBeenCalled();
        });

        it('writes a single occurrence without a count suffix', () => {
            report({ ...payload, count: 1, context: undefined });

            const [, , message] = (log as jest.Mock).mock.calls[0];
            expect(message).toBe('renderer timer.finished-session: An object could not be cloned.');
        });

        it('refuses a malformed report without writing anything', () => {
            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

            report({ ...payload, scope: undefined });
            report({ ...payload, message: 'x'.repeat(4097) });
            report({ ...payload, context: 42 });
            report({ ...payload, count: 0 });

            expect(log).not.toHaveBeenCalled();
            expect(consoleError).toHaveBeenCalled();
        });

        it('drops a report from an untrusted sender', () => {
            const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});

            commands['reportDataFailure'](untrustedEvent, payload);

            expect(log).not.toHaveBeenCalled();
            expect(consoleWarn).toHaveBeenCalledWith(
                '[ipc] blocked a command from an untrusted sender'
            );
        });
    });

    describe('user file cleanup', () => {
        it('marks the completion of a delete-all in data.log', async () => {
            await handlers['clearUserFiles'](trustedEvent);

            expect(clearUserFiles).toHaveBeenCalled();
            // The tables are cleared from the renderer, so this is the only
            // trace of the deletion on the main-process side.
            expect(log).toHaveBeenCalledWith('data', 'info', 'all user data cleared');
        });
    });

    describe('data transfer', () => {
        const emptyData = { records: [], cards: {}, lists: {}, boards: {}, move: [] };
        const tempFiles: string[] = [];

        function tempFile(name: string, content?: string) {
            const file = path.join(tmpdir(), `pomodoro-ipc-${process.pid}-${name}.json`);
            tempFiles.push(file);
            if (content !== undefined) {
                writeFileSync(file, content, 'utf8');
            }
            return file;
        }

        afterAll(() => {
            for (const file of tempFiles) {
                rmSync(file, { force: true });
            }
        });

        it('cancels the export without reading or writing data', async () => {
            (dialog.showSaveDialog as jest.Mock).mockResolvedValue({ canceled: true });

            await expect(handlers['exportData'](trustedEvent)).resolves.toEqual({
                status: 'cancelled',
            });
            expect(readAllData).not.toHaveBeenCalled();
        });

        it('writes an export with its header and returns its metadata', async () => {
            const file = tempFile('export');
            (dialog.showSaveDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePath: file,
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);

            const result = await handlers['exportData'](trustedEvent);

            expect(result.status).toBe('written');
            expect(result.filePath).toBe(file);
            const written = JSON.parse(readFileSync(file, 'utf8'));
            expect(written).toMatchObject({
                format: 'pomodoro-logger-export',
                version: 1,
                data: emptyData,
            });
            expect(result.meta.exportedAt).toBe(written.exportedAt);
            expect(result.meta.exportedAtText).toBe(written.exportedAtText);
        });

        it('cancels the import when the picker returns no file', async () => {
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [],
            });

            await expect(handlers['importData'](trustedEvent)).resolves.toEqual({
                status: 'cancelled',
            });
        });

        it('reports a file that is not valid JSON instead of touching the database', async () => {
            const file = tempFile('broken', '{ nope');
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });

            const result = await handlers['importData'](trustedEvent);

            expect(result.status).toBe('invalid');
            expect(result.issues[0].message).toContain('not valid JSON');
            expect(writeAllFile).not.toHaveBeenCalled();
            // The dialog shows one line; data.log keeps the parser's own
            // message, which is what says where the file broke.
            expect(log).toHaveBeenCalledWith(
                'data',
                'warn',
                expect.stringContaining('import refused (not JSON)'),
                expect.stringContaining('JSON')
            );
        });

        it('refuses a JSON file that is not a data export', async () => {
            const file = tempFile('wrong', JSON.stringify({ hello: 'world' }));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });

            const result = await handlers['importData'](trustedEvent);

            expect(result.status).toBe('invalid');
            expect(result.issues.length).toBeGreaterThan(0);
            expect(writeAllFile).not.toHaveBeenCalled();

            const call = (log as jest.Mock).mock.calls.find(([scope]) => scope === 'data');
            expect(call?.[2]).toContain('import refused (validation)');
            expect(call?.[2]).toContain('wrong.json');
            // The whole list, not the shortened one the dialog shows.
            expect(call?.[3]).toContain('records');
        });

        it('replaces all data with a valid import and returns the summary counts', async () => {
            const importedData = {
                ...emptyData,
                records: [
                    {
                        _id: 'r1',
                        apps: {},
                        spentTimeInHour: 1,
                        switchTimes: 0,
                        startTime: 1000,
                    },
                ],
            };
            const file = tempFile('valid', JSON.stringify(importedData));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);

            const result = await handlers['importData'](trustedEvent);

            expect(result).toEqual({
                status: 'imported',
                summary: {
                    counts: {
                        detachedCards: 0,
                        orphanCards: 0,
                        orphanLists: 0,
                        deadMoves: 0,
                        danglingBoardLists: 0,
                        danglingListCards: 0,
                        danglingCardSessions: 0,
                        boardless: 1,
                        unassigned: 0,
                        invalidBoardFixable: 0,
                        invalidBoardBlocked: 0,
                        appHoursOver: 0,
                        appHoursUnder: 0,
                        appHoursMissing: 1,
                        rehomed: 0,
                    },
                    unassignedBoards: [],
                },
                meta: {},
            });
            expect(sendWorkerMessage).not.toHaveBeenCalled();
            expect(writeAllFile).toHaveBeenCalledWith(importedData, emptyData);

            const call = (log as jest.Mock).mock.calls.find(([scope]) => scope === 'data');
            expect(call?.[1]).toBe('info');
            expect(call?.[2]).toContain('import completed');
            expect(call?.[2]).toContain(
                'detachedCards=0 orphanCards=0 orphanLists=0 deadMoves=0 danglingBoardLists=0 ' +
                    'danglingListCards=0 danglingCardSessions=0 boardless=1 unassigned=0 ' +
                    'invalidBoardFixable=0 invalidBoardBlocked=0 appHoursOver=0 appHoursUnder=0 ' +
                    'appHoursMissing=1 rehomed=0'
            );
        });

        it('previews a merge without writing, then applies the choices and logs the result', async () => {
            const file = tempFile('merge-valid', JSON.stringify(emptyData));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);
            const previewPayload = {
                conflicts: [
                    {
                        id: 'card-field:c:title',
                        kind: 'card-field',
                        entityId: 'c',
                        label: 'Card',
                        field: 'title',
                        local: 'Local',
                        import: 'Imported',
                    },
                ],
                optional: [],
            };
            (sendWorkerMessage as jest.Mock)
                .mockResolvedValueOnce({ payload: { preview: previewPayload } })
                .mockResolvedValueOnce({ payload: { merged: emptyData, rehomed: [] } });

            const preview = await handlers['previewMergeData'](trustedEvent);

            expect(preview).toMatchObject({
                status: 'ready',
                preview: previewPayload,
                meta: {},
            });
            expect(typeof (preview as any).token).toBe('string');
            expect(writeAllFile).not.toHaveBeenCalled();
            expect(sendWorkerMessage).toHaveBeenCalledWith({
                type: 'PreviewMerge',
                payload: { local: emptyData, external: emptyData },
            });

            const token = (preview as any).token;
            const applied = await handlers['applyMergeData'](trustedEvent, {
                token,
                choices: { 'card-field:c:title': 'import' },
            });

            expect(applied.status).toBe('imported');
            expect(sendWorkerMessage).toHaveBeenLastCalledWith({
                type: 'ApplyMerge',
                payload: {
                    local: emptyData,
                    external: emptyData,
                    choices: { 'card-field:c:title': 'import' },
                },
            });
            expect(writeAllFile).toHaveBeenCalledWith(emptyData, emptyData);
            const call = (log as jest.Mock).mock.calls.find(
                ([scope, , message]) =>
                    scope === 'data' && String(message).includes('merge completed')
            );
            expect(call).toBeDefined();
            expect(call?.[2]).toContain(
                'detachedCards=0 orphanCards=0 orphanLists=0 deadMoves=0 danglingBoardLists=0 ' +
                    'danglingListCards=0 danglingCardSessions=0 boardless=0 unassigned=0 ' +
                    'invalidBoardFixable=0 invalidBoardBlocked=0 appHoursOver=0 appHoursUnder=0 ' +
                    'appHoursMissing=0 rehomed=0'
            );

            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            await expect(
                handlers['applyMergeData'](trustedEvent, { token, choices: {} })
            ).rejects.toThrow(/expired/i);
            consoleError.mockRestore();
        });

        it('cancels a pending merge preview so its token cannot be applied', async () => {
            const file = tempFile('merge-cancel', JSON.stringify(emptyData));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);
            (sendWorkerMessage as jest.Mock).mockResolvedValueOnce({
                payload: { preview: { conflicts: [], optional: [] } },
            });

            const preview = await handlers['previewMergeData'](trustedEvent);
            const token = (preview as any).token;
            await handlers['cancelMergeData'](trustedEvent, { token });

            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            await expect(
                handlers['applyMergeData'](trustedEvent, { token, choices: {} })
            ).rejects.toThrow(/expired/i);
            consoleError.mockRestore();
            expect(writeAllFile).not.toHaveBeenCalled();
        });

        it('refuses merge choices that are not local/import decisions', async () => {
            const file = tempFile('merge-bad-choices', JSON.stringify(emptyData));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);
            (sendWorkerMessage as jest.Mock).mockResolvedValueOnce({
                payload: { preview: { conflicts: [], optional: [] } },
            });
            const preview = await handlers['previewMergeData'](trustedEvent);

            const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
            await expect(
                handlers['applyMergeData'](trustedEvent, {
                    token: (preview as any).token,
                    choices: { 'x:y': 'mine' },
                })
            ).rejects.toThrow(/one of/);
            consoleError.mockRestore();
        });

        it('writes the boardless session group to data.log', async () => {
            const importedData = {
                ...emptyData,
                records: [
                    {
                        _id: 'r1',
                        apps: {},
                        spentTimeInHour: 0.5,
                        switchTimes: 0,
                        startTime: 1000,
                    },
                    {
                        _id: 'r2',
                        apps: {},
                        spentTimeInHour: 0.25,
                        switchTimes: 0,
                        startTime: 2000,
                        boardId: 'gone',
                    },
                ],
            };
            const file = tempFile('unknown', JSON.stringify(importedData));
            (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
                canceled: false,
                filePaths: [file],
            });
            (readAllData as jest.Mock).mockResolvedValue(emptyData);

            const result = await handlers['importData'](trustedEvent);

            expect(result.status).toBe('imported');
            if (result.status !== 'imported') {
                return;
            }
            expect(result.summary.counts.boardless).toBe(2);
            expect(result.summary.counts.unassigned).toBe(0);
            expect(result.summary.counts.invalidBoardFixable).toBe(0);
            expect(result.summary.counts.invalidBoardBlocked).toBe(0);

            const calls = (log as jest.Mock).mock.calls.filter(([scope]) => scope === 'data');
            const headline = calls.find(([, , message]) =>
                String(message).includes('import completed')
            );
            expect(headline?.[2]).toContain('detachedCards=0');
            expect(headline?.[2]).toContain('boardless=2');
            expect(headline?.[2]).toContain('unassigned=0');
            expect(headline?.[2]).toContain('invalidBoardFixable=0');
            expect(headline?.[2]).toContain('invalidBoardBlocked=0');
            expect(headline?.[2]).not.toContain('unknownBoard=');
            expect(headline?.[2]).not.toContain('noBoard=');

            const boardless = calls.find(([, , message]) =>
                String(message).includes('pomodoros without a card or a valid board')
            );
            expect(boardless?.[2]).toContain('(boardless=2)');
            expect(boardless?.[3]).toContain('session=r1');
            expect(boardless?.[3]).toContain('session=r2');
            expect(boardless?.[3]).toContain('board=gone');
        });

        it('returns the selected wallpaper path or nothing when cancelled', async () => {
            (dialog.showOpenDialog as jest.Mock).mockResolvedValueOnce({
                canceled: false,
                filePaths: ['C:\\wallpapers\\one.png'],
            });

            await expect(handlers['selectWallpaper'](trustedEvent)).resolves.toBe(
                'C:\\wallpapers\\one.png'
            );

            (dialog.showOpenDialog as jest.Mock).mockResolvedValueOnce({
                canceled: true,
                filePaths: [],
            });
            await expect(handlers['selectWallpaper'](trustedEvent)).resolves.toBeUndefined();
        });

        it('returns the selected reminder sound or nothing when cancelled', async () => {
            (dialog.showOpenDialog as jest.Mock).mockResolvedValueOnce({
                canceled: false,
                filePaths: ['C:\\sounds\\rain.mp3'],
            });

            await expect(handlers['selectSound'](trustedEvent)).resolves.toBe(
                'C:\\sounds\\rain.mp3'
            );
            // The picker is the only format check: the file itself is used in
            // place, never copied, so the row has to start from a narrow list.
            const calls = (dialog.showOpenDialog as jest.Mock).mock.calls;
            expect(calls[calls.length - 1]?.[0].filters[0]).toEqual(
                expect.objectContaining({
                    extensions: expect.arrayContaining(['mp3', 'wav', 'ogg']),
                })
            );

            (dialog.showOpenDialog as jest.Mock).mockResolvedValueOnce({
                canceled: true,
                filePaths: [],
            });
            await expect(handlers['selectSound'](trustedEvent)).resolves.toBeUndefined();
        });
    });
});

describe('repair dialog logs', () => {
    const dbRepo = (name: 'cardsDB' | 'listsDB' | 'kanbanDB' | 'moveDB' | 'sessionDB') =>
        (DBs as any)[name] as {
            insert: (doc: any) => Promise<unknown>;
            clearSync: () => void;
        };
    const app = (hours: number) => ({
        A: { appName: 'A', spentTimeInHour: hours, titleSpentTime: {} },
    });

    const seed = async () => {
        await dbRepo('kanbanDB').insert([
            {
                _id: 'b1',
                name: 'Work',
                description: '',
                lists: ['l1', 'goneList'],
                focusedList: 'l1',
                doneList: '',
                relatedSessions: [],
                spentHours: 0,
            },
        ]);
        await dbRepo('listsDB').insert([
            { _id: 'l1', title: 'Todo', cards: ['c1', 'goneCard', 'c1'] },
            { _id: 'l2', title: 'Old', cards: ['c2'] },
        ]);
        await dbRepo('cardsDB').insert([
            {
                _id: 'c1',
                title: 'Card One',
                content: '',
                sessionIds: ['s1', 'goneSession', 's1', 'sDead'],
                spentTimeInHour: { estimated: 0, actual: 1 },
            },
            {
                _id: 'c2',
                title: 'Old Card',
                content: '',
                sessionIds: [],
                spentTimeInHour: { estimated: 0, actual: 0 },
            },
            {
                _id: 'c3',
                title: 'Draft',
                content: '',
                sessionIds: [],
                spentTimeInHour: { estimated: 0, actual: 0 },
            },
        ]);
        await dbRepo('moveDB').insert([
            { cardId: 'goneCard', fromListId: 'l1', toListId: 'l2', time: 2 },
            { cardId: 'c1', fromListId: 'l1', toListId: 'goneList', time: 3 },
        ]);
        await dbRepo('sessionDB').insert([
            { _id: 's1', startTime: 1000, spentTimeInHour: 0.5, boardId: 'b1', apps: app(0.5) },
            {
                _id: 'sDead',
                startTime: 2000,
                spentTimeInHour: 0.25,
                boardId: 'goneBoard',
                apps: app(0.25),
            },
            {
                _id: 'sOver',
                startTime: 3000,
                spentTimeInHour: 1,
                boardId: 'b1',
                apps: app(1.5),
            },
            {
                _id: 'sUnder',
                startTime: 4000,
                spentTimeInHour: 1,
                boardId: 'b1',
                apps: app(0.5),
            },
            { _id: 'sMissing', startTime: 5000, spentTimeInHour: 1, boardId: 'b1', apps: {} },
        ]);
    };

    const dataLogCalls = () =>
        (log as jest.Mock).mock.calls.filter(([scope]) => scope === 'data') as [
            string,
            string,
            string,
            string?,
        ][];
    const messages = () => dataLogCalls().map((call) => call[2]);
    const detailFor = (prefix: string): string =>
        dataLogCalls().find((call) => call[2].startsWith(prefix))?.[3] ?? '';

    beforeEach(async () => {
        jest.clearAllMocks();
        init.win = mockWin;
        mockWin.webContents = webContents;
        mockWin.isDestroyed.mockReturnValue(false);
        setup();
        await loadDBs(['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB']);
        runInTransaction(() => {
            for (const name of ['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB'] as const) {
                dbRepo(name).clearSync();
            }
        });
        await seed();
    });

    it('writes the data-check scan block then the calibration scan block for the settings check button', async () => {
        await handlers['scanDataIssues'](trustedEvent, true);

        const logged = messages();
        expect(logged[0]).toBe(
            'data check scan detachedCards=1 orphanCards=1 orphanLists=1 deadMoves=2 ' +
                'danglingBoardLists=1 danglingListCards=2 danglingCardSessions=2 ' +
                'invalidBoardFixable=1 invalidBoardBlocked=0 appHoursOver=1 appHoursUnder=1 ' +
                'appHoursMissing=1'
        );
        expect(
            logged.indexOf('app-hours scan appHoursOver=1 appHoursUnder=1 appHoursMissing=1')
        ).toBeGreaterThan(0);
        expect(
            logged.indexOf('pomodoros whose app hours exceed their total (appHoursOver=1)')
        ).toBeGreaterThan(
            logged.indexOf('app-hours scan appHoursOver=1 appHoursUnder=1 appHoursMissing=1')
        );

        expect(detailFor('cards from deleted boards or lists (detachedCards=1)')).toContain(
            'card=c2 title="Old Card" spent=0.00h sessions=0 list=l2 listTitle="Old"'
        );
        expect(detailFor('move records naming missing cards or lists (deadMoves=2)')).toContain(
            'card=c1 title="Card One" from=l1 to=goneList time=1970-01-01T00:00:00.003Z'
        );
        expect(
            detailFor(
                'pomodoros on a card with an invalid board, fixable automatically (invalidBoardFixable=1)'
            )
        ).toBe(
            'session=sDead board=goneBoard start=1970-01-01T00:00:02.000Z spent=0.25h apps=1 ' +
                'target=b1 name="Work"'
        );
        expect(
            logged.some((message) =>
                message.startsWith('pomodoros without a card or a valid board')
            )
        ).toBe(false);
        expect(
            logged.some((message) =>
                message.startsWith('pomodoros on a valid board but not on any card')
            )
        ).toBe(false);
        expect(detailFor('pomodoros whose app hours exceed their total (appHoursOver=1)')).toBe(
            'session=sOver start=1970-01-01T00:00:03.000Z spent=1.00h appHours=1.50h ' +
                'delta=0.50h state=over'
        );
    });

    it('writes a calibration scan log only on the flagged calibration request', async () => {
        await handlers['scanSessionHours'](trustedEvent, true);

        const logged = messages();
        expect(logged[0]).toBe('app-hours scan appHoursOver=1 appHoursUnder=1 appHoursMissing=1');
        expect(logged).toContain(
            'pomodoros whose app hours fall short of their total (appHoursUnder=1)'
        );
        expect(logged).toContain('pomodoros with no app breakdown (appHoursMissing=1)');
        expect(logged.some((message) => message.startsWith('data check scan'))).toBe(false);

        (log as jest.Mock).mockClear();
        await handlers['scanSessionHours'](trustedEvent, false);
        await handlers['scanSessionHours'](trustedEvent);
        await handlers['scanDataIssues'](trustedEvent);
        expect(dataLogCalls()).toHaveLength(0);
    });

    it('writes a zero calibration summary when the rescan finds nothing to rewrite', async () => {
        runInTransaction(() => {
            dbRepo('sessionDB').clearSync();
        });
        await handlers['recalibrateSessionHours'](trustedEvent, {
            over: true,
            under: false,
        });
        expect(messages()).toEqual([
            'app-hours calibration repaired=0 skipped=0 over=true under=false',
        ]);
    });

    it('writes the repair summary and categorized details, even for a no-op repair', async () => {
        await handlers['repairData'](trustedEvent, {
            cardIds: ['c3'],
            listIds: ['l2'],
            removeOrphanMoves: true,
            listCardRefIds: ['l1'],
            boardListRefIds: ['b1'],
            cardSessionRefIds: ['c1'],
            boardSessionIds: ['sDead'],
        });

        const logged = messages();
        expect(logged[0]).toBe(
            'data check repair removedCards=1 removedLists=1 removedMoves=2 ' +
                'repairedRefs=5 fixedBoardSessions=1'
        );
        expect(logged).toContain('removed cards (removedCards=1)');
        expect(detailFor('removed cards (removedCards=1)')).toBe('card=c3 title="Draft"');
        expect(detailFor('removed lists (removedLists=1)')).toBe('list=l2 title="Old"');
        expect(detailFor('reference owners repaired (repairedRefOwners=3)')).toContain(
            'kind=listCards owner=l1 removed=2'
        );
        expect(detailFor('pomodoros aligned to their board (boardSessionUpdates=1)')).toBe(
            'session=sDead target=b1'
        );

        (log as jest.Mock).mockClear();
        await handlers['repairData'](trustedEvent, {
            cardIds: [],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: [],
        });
        expect(messages()).toEqual([
            'data check repair removedCards=0 removedLists=0 removedMoves=0 ' +
                'repairedRefs=0 fixedBoardSessions=0',
        ]);
    });

    it('does not write a repair log for moving a card back into a list', async () => {
        await handlers['moveCardToBoard'](trustedEvent, {
            cardId: 'c3',
            targetListId: 'l1',
        });
        expect(messages()).toHaveLength(0);
    });

    it('leaves data.log alone when a scan or repair request is rejected', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        await expect(handlers['scanDataIssues'](trustedEvent, 'yes')).rejects.toThrow(/boolean/);
        await expect(handlers['repairData'](trustedEvent, null)).rejects.toThrow();
        consoleError.mockRestore();
        expect(dataLogCalls()).toHaveLength(0);
    });
});
