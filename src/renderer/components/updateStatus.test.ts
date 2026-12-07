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
