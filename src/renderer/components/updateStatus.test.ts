import {
    beginDownload,
    closeInstallConfirm,
    closeUpdateDialog,
    getUpdateStatus,
    openInstallConfirm,
    openUpdateDialog,
    reportAvailable,
    reportDownloaded,
    reportDownloadError,
    reportInstallError,
    reportProgress,
    requestInstall,
    resetUpdateStatus,
    restoreUpdateStatus,
} from './updateStatus';

beforeEach(() => {
    resetUpdateStatus();
});

describe('updateStatus', () => {
    it('keeps the available update after the dialog is closed', () => {
        reportAvailable({ version: '1.2.3', size: 78_100_000 });
        openUpdateDialog();

        expect(getUpdateStatus()).toMatchObject({
            phase: 'available',
            dialogOpen: true,
            info: { version: '1.2.3', size: 78_100_000 },
        });

        closeUpdateDialog();

        expect(getUpdateStatus()).toMatchObject({
            phase: 'available',
            dialogOpen: false,
            info: { version: '1.2.3' },
        });
    });

    it('starts a download from the available update and stores its progress', () => {
        reportAvailable({ version: '1.2.3' });

        expect(beginDownload()).toBe(true);
        reportProgress({
            percent: 42,
            bytesPerSecond: 2_100_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            info: { version: '1.2.3' },
            progress: {
                percent: 42,
                bytesPerSecond: 2_100_000,
                transferred: 42_500_000,
                total: 100_000_000,
            },
        });
    });

    it('ignores progress that arrives after the download finished', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        reportProgress({
            percent: 100,
            bytesPerSecond: 0,
            transferred: 100_000_000,
            total: 100_000_000,
        });

        expect(getUpdateStatus().phase).toBe('downloaded');
    });

    it('keeps the release-notes dialog open while the download starts', () => {
        reportAvailable({ version: '1.2.3' });
        openUpdateDialog();

        beginDownload();

        // Automatic download flips the phase before the user can read the
        // notes; the dialog has to survive it, or the notes flash away.
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            dialogOpen: true,
        });
    });

    it('keeps the release-notes dialog open when the download finishes', () => {
        reportAvailable({ version: '1.2.3' });
        openUpdateDialog();
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        // The notes are still readable after the bytes arrive, and the chip is
        // hidden behind the dialog until the user closes it.
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            dialogOpen: true,
        });
    });

    it('closes the dialog during the download', () => {
        reportAvailable({ version: '1.2.3' });
        openUpdateDialog();
        beginDownload();

        closeUpdateDialog();

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            dialogOpen: false,
        });
    });

    it('keeps a download failure for the retry action', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloadError('network is unreachable');

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'download',
            message: 'network is unreachable',
            info: { version: '1.2.3' },
        });

        expect(beginDownload()).toBe(true);
        expect(getUpdateStatus().phase).toBe('downloading');
    });

    it('does not let an available event interrupt a running download', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();

        expect(reportAvailable({ version: '1.2.4' })).toBe(false);
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            info: { version: '1.2.3' },
        });
    });

    it('turns a finished download into one install request', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        expect(requestInstall()).toBe(true);
        expect(getUpdateStatus()).toMatchObject({
            phase: 'installing',
            info: { version: '1.2.3' },
        });

        expect(requestInstall()).toBe(false);
        expect(getUpdateStatus().phase).toBe('installing');
    });

    it('asks before installing and keeps the finished download on cancel', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });

        openInstallConfirm();
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            info: { version: '1.2.3' },
            confirmOpen: true,
        });

        closeInstallConfirm();

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            confirmOpen: false,
        });
    });

    it('asks again when the install failed and is retried', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        reportInstallError('installer failed');

        openInstallConfirm();
        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            confirmOpen: true,
        });

        closeInstallConfirm();

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            confirmOpen: false,
        });
    });

    it('keeps an install failure so the install can be retried', () => {
        reportAvailable({ version: '1.2.3' });
        beginDownload();
        reportDownloaded({ version: '1.2.3' });
        reportInstallError('installer failed');

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            message: 'installer failed',
            info: { version: '1.2.3' },
        });

        expect(requestInstall()).toBe(true);
        expect(getUpdateStatus().phase).toBe('installing');
    });
});

describe('restoring the update state after a reload', () => {
    it('restores a running download with its progress', () => {
        expect(
            restoreUpdateStatus({
                phase: 'downloading',
                info: { version: '1.2.3' },
                progress: {
                    percent: 42,
                    bytesPerSecond: 2_100_000,
                    transferred: 42_500_000,
                    total: 100_000_000,
                },
            })
        ).toBe(true);

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            info: { version: '1.2.3' },
            progress: { percent: 42, transferred: 42_500_000, total: 100_000_000 },
        });
    });

    it('restores an available update with the dialog closed', () => {
        restoreUpdateStatus({ phase: 'available', info: { version: '1.2.3' } });

        expect(getUpdateStatus()).toMatchObject({
            phase: 'available',
            info: { version: '1.2.3' },
            dialogOpen: false,
        });
    });

    it('restores a finished download without reopening the install prompt', () => {
        restoreUpdateStatus({ phase: 'downloaded', info: { version: '1.2.3' } });

        // A restored chip is a silent entry point; nothing may be put on screen
        // by the reload itself.
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            info: { version: '1.2.3' },
            confirmOpen: false,
        });
    });

    it('restores a download failure', () => {
        restoreUpdateStatus({
            phase: 'error',
            info: { version: '1.2.3' },
            failedPhase: 'download',
            message: 'network dropped',
        });

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'download',
            message: 'network dropped',
            confirmOpen: false,
            // Already reported before the reload; the chip is the reminder.
            notified: true,
        });
    });

    it('ignores a progress event older than the restored snapshot', () => {
        restoreUpdateStatus({
            phase: 'downloading',
            info: { version: '1.2.3' },
            progress: {
                percent: 50,
                bytesPerSecond: 1,
                transferred: 50_000_000,
                total: 100_000_000,
            },
        });

        reportProgress({
            percent: 30,
            bytesPerSecond: 1,
            transferred: 30_000_000,
            total: 100_000_000,
        });

        // Regression: a queued event replayed after the snapshot used to pull
        // the progress bar back to an older percentage.
        expect(getUpdateStatus()).toMatchObject({ progress: { percent: 50 } });
    });

    it('does nothing without a snapshot', () => {
        expect(restoreUpdateStatus(null)).toBe(false);

        expect(getUpdateStatus().phase).toBe('idle');
    });

    it('keeps the state an event already delivered', () => {
        reportAvailable({ version: '1.2.3' });

        const restored = restoreUpdateStatus({
            phase: 'downloading',
            info: { version: '1.2.3' },
            progress: { percent: 0, bytesPerSecond: 0, transferred: 0, total: 0 },
        });

        // The subscription runs before the snapshot request; an event that got
        // through first is newer than the snapshot it raced.
        expect(restored).toBe(false);
        expect(getUpdateStatus().phase).toBe('available');
    });
});
