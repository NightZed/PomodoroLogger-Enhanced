import { setAutoDownloadEnabled } from './components/updateFlow';
import { readCachedReleaseNotes } from './components/updateNotesCache';
import { getUpdateStatus, resetUpdateStatus } from './components/updateStatus';
import { preview } from './updatePreview';

const originalApi = (window as any).api;

beforeEach(() => {
    jest.useFakeTimers();
    resetUpdateStatus();
    window.localStorage.clear();
    setAutoDownloadEnabled(false);
    // The automatic path ends in `window.api.downloadUpdate`; the preview does
    // not intercept it here, so the boundary needs a stub.
    (window as any).api = { downloadUpdate: () => {} };
});

afterEach(() => {
    jest.useRealTimers();
    resetUpdateStatus();
    setAutoDownloadEnabled(false);
    (window as any).api = originalApi;
});

describe('update preview', () => {
    it('shows the notes of a found release and caches them', () => {
        preview.available('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'available', dialogOpen: true });
        expect(readCachedReleaseNotes()).toEqual({
            version: '1.2.3',
            releaseNotes: '预览用的更新说明。',
        });
    });

    it('does not reopen the notes for a version it already prompted', () => {
        preview.available('1.2.3');
        preview.reset();
        preview.available('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'available', dialogOpen: false });
    });

    it('starts the automatic download when the setting is on', () => {
        setAutoDownloadEnabled(true);

        preview.available('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'downloading', dialogOpen: true });
    });

    it('keeps the chip only and still downloads when the version was already prompted', () => {
        setAutoDownloadEnabled(true);
        preview.available('1.2.3');
        preview.reset();

        preview.available('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'downloading', dialogOpen: false });
    });

    it('stays on the available chip when pending() is used', () => {
        preview.pending('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'available', dialogOpen: false });
        expect(readCachedReleaseNotes()?.version).toBe('1.2.3');
    });

    // Regression: the simulated download used to report a fresh 9.9.9 payload,
    // so previewing a custom version silently reset the chip to the constant.
    it('keeps the previewed version through the simulated download', () => {
        preview.pending('1.2.3');
        preview.download();
        jest.advanceTimersByTime(30_000);

        const status = getUpdateStatus();
        expect(status.phase).toBe('downloaded');
        expect(status.phase === 'downloaded' ? status.info.version : undefined).toBe('1.2.3');
    });

    it('downloads a differential package by default', () => {
        preview.pending('1.2.3');
        preview.download();
        jest.advanceTimersByTime(1000);

        const status = getUpdateStatus();
        expect(status.phase).toBe('downloading');
        if (status.phase !== 'downloading') {
            return;
        }
        expect(status.progress.total).toBeLessThan(status.info.size ?? 0);
    });

    it('cycles speeds across KB/s, MB/s and the no-speed dash so the adaptive chip can be watched', () => {
        preview.pending('1.2.3');
        preview.download();

        const speeds: number[] = [];
        for (let i = 0; i < 6; i++) {
            jest.advanceTimersByTime(1000);
            const status = getUpdateStatus();
            if (status.phase === 'downloading') {
                speeds.push(status.progress.bytesPerSecond);
            }
        }

        expect(speeds.some((speed) => speed > 0 && speed < 1_000_000)).toBe(true);
        expect(speeds.some((speed) => speed >= 10_000_000)).toBe(true);
        expect(speeds).toContain(0);
    });

    it('downloads the whole installer when asked for the full package', () => {
        preview.pending('1.2.3');
        preview.download({ full: true });
        jest.advanceTimersByTime(1000);

        const status = getUpdateStatus();
        expect(status.phase).toBe('downloading');
        if (status.phase !== 'downloading') {
            return;
        }
        expect(status.progress.total).toBe(status.info.size);
    });

    it('uses the total passed to progress() for a differential download', () => {
        preview.pending('1.2.3');
        preview.progress(42, 2_000_000, 5_100_000);

        const status = getUpdateStatus();
        expect(status.phase === 'downloading' ? status.progress : undefined).toEqual({
            percent: 42,
            bytesPerSecond: 2_000_000,
            transferred: 2_142_000,
            total: 5_100_000,
        });
    });

    it('reaches the install-failed state from the available one', () => {
        preview.pending('1.2.3');
        preview.installFailed('预览：模拟安装失败');

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            message: '预览：模拟安装失败',
        });
    });

    it('retries a failed download', () => {
        preview.pending('1.2.3');
        preview.failed();
        preview.progress(10);

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            progress: { percent: 10 },
        });
    });
});
