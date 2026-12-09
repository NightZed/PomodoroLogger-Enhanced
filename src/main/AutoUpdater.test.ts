import { autoUpdater } from 'electron-updater';
import { AutoUpdater } from './AutoUpdater';
import { UpdateEventName } from './ipc/type';
import { logError } from './log';

jest.mock('./log', () => ({ log: jest.fn(), logError: jest.fn() }));

// electron-updater requires `electron`, which is not available in the plain Node
// environment used by jest, so it is replaced by a plain event emitter.
jest.mock('electron-updater', () => {
    const { EventEmitter } = require('events');
    const updater: any = new EventEmitter();
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false;
    updater.logger = null;
    updater.setFeedURL = jest.fn();
    updater.checkForUpdates = jest.fn(() => Promise.resolve(null));
    updater.downloadUpdate = jest.fn(() => Promise.resolve([]));
    updater.quitAndInstall = jest.fn();
    return { autoUpdater: updater };
});

describe('AutoUpdater', () => {
    const mockUpdater = autoUpdater as any;
    let consoleError: jest.SpyInstance;

    function createUpdater() {
        const events: { type: string; info: any }[] = [];
        const updater = new AutoUpdater((type: string, info: any) => {
            events.push({ type, info });
        });

        return { updater, events };
    }

    beforeEach(() => {
        jest.clearAllMocks();
        // Several cases trigger the updater's expected error path; the events
        // they assert are the observable contract, not the console line.
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        // AutoUpdater registers its listeners on the shared autoUpdater instance
        mockUpdater.removeAllListeners();
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('should report one failure with a single event', () => {
        const { updater, events } = createUpdater();

        updater.checkUpdate(true);
        mockUpdater.emit('error', new Error('network is unreachable'));

        // Regression: the same error used to be forwarded twice, which made the
        // renderer show two identical notifications.
        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: { phase: 'check', message: 'network is unreachable' },
            },
        ]);
    });

    it('should stay quiet while a new release has no channel file yet', () => {
        const { updater, events } = createUpdater();

        updater.checkUpdate();
        const err: any = new Error('Cannot find latest.yml in the latest release artifacts');
        err.code = 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND';
        mockUpdater.emit('error', err);

        expect(events).toEqual([]);
    });

    it('should explain the missing channel file to a manual check', () => {
        const { updater, events } = createUpdater();

        updater.checkUpdate(true);
        const err: any = new Error('Cannot find latest.yml in the latest release artifacts');
        err.code = 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND';
        mockUpdater.emit('error', err);

        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: {
                    phase: 'check',
                    message:
                        'The release artifacts are still being uploaded, please try again later',
                },
            },
        ]);
    });

    it('logs a background check failure without bothering the user', () => {
        const { updater, events } = createUpdater();

        updater.checkUpdate();
        const err = new Error('offline');
        mockUpdater.emit('error', err);

        // Silencing the UI must not silence the diagnosis: a packaged build has
        // no console, so app.log is the only place the failure is visible.
        expect(logError).toHaveBeenCalledWith('app', 'updater: check phase failed', err);
        expect(events).toEqual([]);
    });

    it('should mark download failures as download phase', () => {
        const { updater, events } = createUpdater();

        updater.download();
        mockUpdater.emit('error', new Error('download aborted'));

        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: { phase: 'download', message: 'download aborted' },
            },
        ]);
    });

    it('should join release notes given as an array', () => {
        const { events } = createUpdater();

        mockUpdater.emit('update-available', {
            version: '1.2.3',
            releaseName: 'v1.2.3',
            releaseNotes: [{ version: '1.2.3', note: 'first note' }, { note: 'second note' }],
        });

        expect(events).toEqual([
            {
                type: UpdateEventName.Available,
                info: {
                    version: '1.2.3',
                    releaseName: 'v1.2.3',
                    releaseNotes: 'first note\n\nsecond note',
                },
            },
        ]);
    });

    it('should keep release notes given as a string', () => {
        const { events } = createUpdater();

        mockUpdater.emit('update-available', {
            version: '1.2.3',
            releaseName: 'v1.2.3',
            releaseNotes: 'plain note',
        });

        expect(events[0].info.releaseNotes).toBe('plain note');
    });

    it('forwards the installer size so the chip can show it before downloading', () => {
        const { events } = createUpdater();

        mockUpdater.emit('update-available', {
            version: '1.2.3',
            files: [{ url: 'PomodoroLogger-Enhanced-Setup-1.2.3.exe', size: 78_100_000 }],
        });

        expect(events[0].info.size).toBe(78_100_000);
    });

    // Regression: the "you are up to date" event used to carry a ready-made
    // sentence, so the renderer never saw the notes of the version it is
    // actually running. The What's New dialog could only ever be empty in the
    // most common case.
    it('forwards the release notes with the not-available event', () => {
        const { events } = createUpdater();

        mockUpdater.emit('update-not-available', {
            version: '1.2.3',
            releaseName: 'v1.2.3',
            releaseNotes: 'the notes of the installed version',
        });

        expect(events).toEqual([
            {
                type: UpdateEventName.NotAvailable,
                info: {
                    version: '1.2.3',
                    releaseName: 'v1.2.3',
                    releaseNotes: 'the notes of the installed version',
                },
            },
        ]);
    });

    it('forwards the update info with the downloaded event', () => {
        const { events } = createUpdater();

        mockUpdater.emit('update-downloaded', {
            version: '1.2.3',
            releaseName: 'v1.2.3',
            files: [{ url: 'PomodoroLogger-Enhanced-Setup-1.2.3.exe', size: 78_100_000 }],
        });

        expect(events).toEqual([
            {
                type: UpdateEventName.Downloaded,
                info: {
                    version: '1.2.3',
                    releaseName: 'v1.2.3',
                    size: 78_100_000,
                },
            },
        ]);
    });

    it('forwards the downloaded bytes and total with the progress', () => {
        const { events } = createUpdater();

        mockUpdater.emit('download-progress', {
            percent: 42.5,
            transferred: 42_500_000,
            total: 100_000_000,
            bytesPerSecond: 1_250_000,
            delta: 1_250_000,
        });

        expect(events[0].info).toEqual({
            percent: 42.5,
            bytesPerSecond: 1_250_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });
    });

    it('starts only one download at a time', () => {
        const { updater } = createUpdater();

        updater.download();
        updater.download();

        expect(mockUpdater.downloadUpdate).toHaveBeenCalledTimes(1);
    });

    it('reports the speed over the last five seconds, not the average since the start', () => {
        jest.useFakeTimers();
        try {
            jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
            const { updater, events } = createUpdater();
            updater.download();

            jest.setSystemTime(new Date('2026-01-01T00:00:01Z'));
            mockUpdater.emit('download-progress', {
                percent: 1,
                transferred: 1_000_000,
                total: 100_000_000,
                bytesPerSecond: 1_000_000,
            });

            jest.setSystemTime(new Date('2026-01-01T00:00:02Z'));
            mockUpdater.emit('download-progress', {
                percent: 3,
                transferred: 3_000_000,
                total: 100_000_000,
                // Cumulative average: 3 MB in 2s.
                bytesPerSecond: 1_500_000,
            });

            expect(events[1].info.bytesPerSecond).toBe(2_000_000);
        } finally {
            jest.useRealTimers();
        }
    });

    it('should report a skipped check instead of staying silent in an unpackaged app', () => {
        const { updater, events } = createUpdater();
        // Regression: electron-updater resolves without emitting anything when the
        // app is not packaged, so the "Check Update" button kept spinning until its
        // 30s safety timeout, without any explanation.
        (updater as any).isPackaged = () => false;

        updater.checkUpdate(true);

        expect(mockUpdater.checkForUpdates).not.toHaveBeenCalled();
        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: {
                    phase: 'check',
                    message: expect.stringContaining('installed application'),
                    skipped: true,
                },
            },
        ]);
    });

    it('should not check twice in parallel', () => {
        const { updater } = createUpdater();

        updater.checkUpdate(true);
        updater.checkUpdate(true);

        expect(mockUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    });

    it('should swallow the rejection of electron-updater', async () => {
        const { updater } = createUpdater();
        mockUpdater.checkForUpdates.mockImplementationOnce(() =>
            Promise.reject(new Error('check failed'))
        );

        updater.checkUpdate(true);
        mockUpdater.emit('error', new Error('check failed'));

        // no unhandled rejection should be raised by the bare call above
        await Promise.resolve();
    });

    it('should install non-silently so the installer shows its progress banner', () => {
        const { updater } = createUpdater();

        updater.quitAndInstall();

        // Non-silent installs show the native NSIS progress banner and always
        // relaunch the app when the installation finishes (electron-updater forces
        // isForceRunAfter for non-silent installs).
        expect(mockUpdater.quitAndInstall).toHaveBeenCalledWith(false);
    });

    it('should mark install failures as install phase', () => {
        const { updater, events } = createUpdater();

        updater.quitAndInstall();
        mockUpdater.emit('error', new Error('no valid update available'));

        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: { phase: 'install', message: 'no valid update available' },
            },
        ]);
    });

    it('reports whether the installer was actually started', () => {
        const { updater } = createUpdater();

        expect(updater.quitAndInstall()).toBe(true);
    });

    it('reports a failed install so the renderer can retry', () => {
        const { updater, events } = createUpdater();
        mockUpdater.quitAndInstall.mockImplementationOnce(() => {
            mockUpdater.emit('error', new Error('cannot start installer'));
        });

        // Regression: `InstallUpdate` used to clear `win` before calling
        // quitAndInstall, so this synchronous error was dropped and the chip
        // never showed the retry state.
        expect(updater.quitAndInstall()).toBe(false);
        expect(events).toEqual([
            {
                type: UpdateEventName.Error,
                info: { phase: 'install', message: 'cannot start installer' },
            },
        ]);
    });

    it('can start a fresh install after a failure', () => {
        const { updater } = createUpdater();
        mockUpdater.quitAndInstall.mockImplementationOnce(() => {
            mockUpdater.emit('error', new Error('cannot start installer'));
        });

        expect(updater.quitAndInstall()).toBe(false);
        // The failure must not leave the wrapper thinking an install is still
        // in flight; the chip's retry calls this a second time.
        expect(updater.quitAndInstall()).toBe(true);
    });

    it('gives up after ten seconds so a retry is not swallowed by the guard', async () => {
        jest.useFakeTimers();
        try {
            // A dead proxy: the request never settles.
            mockUpdater.checkForUpdates.mockReturnValueOnce(new Promise(() => undefined));
            const { updater } = createUpdater();

            updater.checkUpdate(true);
            expect(mockUpdater.checkForUpdates).toHaveBeenCalledTimes(1);

            jest.advanceTimersByTime(10000);
            updater.checkUpdate(true);

            expect(mockUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
            await Promise.resolve();
        } finally {
            jest.useRealTimers();
        }
    });

    describe('state snapshot for a reloaded renderer', () => {
        it('has nothing to restore before any check', () => {
            const { updater } = createUpdater();

            expect(updater.getState()).toBeNull();
        });

        it('remembers the available update and its installer size', () => {
            const { updater } = createUpdater();

            mockUpdater.emit('update-available', {
                version: '1.2.3',
                files: [{ url: 'PomodoroLogger-Enhanced-Setup-1.2.3.exe', size: 78_100_000 }],
            });

            expect(updater.getState()).toEqual({
                phase: 'available',
                info: { version: '1.2.3', size: 78_100_000 },
            });
        });

        it('carries the progress and the version while downloading', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });

            mockUpdater.emit('download-progress', {
                percent: 42.5,
                transferred: 42_500_000,
                total: 100_000_000,
                bytesPerSecond: 1_250_000,
                delta: 1_250_000,
            });

            expect(updater.getState()).toMatchObject({
                phase: 'downloading',
                info: { version: '1.2.3' },
                progress: { percent: 42.5, transferred: 42_500_000, total: 100_000_000 },
            });
        });

        it('records the download start before the first progress event', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });

            updater.download();

            expect(updater.getState()).toMatchObject({
                phase: 'downloading',
                info: { version: '1.2.3' },
                progress: { percent: 0, transferred: 0, total: 0 },
            });
        });

        it('marks the finished download', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });

            mockUpdater.emit('update-downloaded', { version: '1.2.3' });

            expect(updater.getState()).toMatchObject({
                phase: 'downloaded',
                info: { version: '1.2.3' },
            });
        });

        it('keeps a download failure with the version', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });
            updater.download();

            mockUpdater.emit('error', new Error('network dropped'));

            expect(updater.getState()).toMatchObject({
                phase: 'error',
                failedPhase: 'download',
                message: 'network dropped',
                info: { version: '1.2.3' },
            });
        });

        it('keeps an install failure with the version', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });
            mockUpdater.emit('update-downloaded', { version: '1.2.3' });

            updater.quitAndInstall();
            mockUpdater.emit('error', new Error('cannot start installer'));

            expect(updater.getState()).toMatchObject({
                phase: 'error',
                failedPhase: 'install',
                info: { version: '1.2.3' },
            });
        });

        it('keeps the finished download when the same version is re-checked', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });
            mockUpdater.emit('update-downloaded', { version: '1.2.3' });

            mockUpdater.emit('update-available', { version: '1.2.3' });

            // A re-check from the Settings page must not turn the restored
            // "restart to update" chip back into "update available".
            expect(updater.getState()).toMatchObject({ phase: 'downloaded' });
        });

        it('offers a newer release even after an older one was downloaded', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });
            mockUpdater.emit('update-downloaded', { version: '1.2.3' });

            mockUpdater.emit('update-available', { version: '1.2.4' });

            expect(updater.getState()).toMatchObject({
                phase: 'available',
                info: { version: '1.2.4' },
            });
        });

        it('clears the snapshot when the release is gone', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });

            mockUpdater.emit('update-not-available', { version: '1.2.3' });

            expect(updater.getState()).toBeNull();
        });

        it('leaves the snapshot alone when a check fails', () => {
            const { updater } = createUpdater();
            mockUpdater.emit('update-available', { version: '1.2.3' });

            updater.checkUpdate(true);
            mockUpdater.emit('error', new Error('network is unreachable'));

            // Regression: a failed re-check used to be able to wipe the update
            // the chip was still showing.
            expect(updater.getState()).toMatchObject({ phase: 'available' });
        });
    });
});
