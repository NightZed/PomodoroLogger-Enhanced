import { readCachedReleaseNotes } from './components/updateNotesCache';
import { getUpdateStatus, resetUpdateStatus } from './components/updateStatus';
import { preview } from './updatePreview';

beforeEach(() => {
    jest.useFakeTimers();
    resetUpdateStatus();
    window.localStorage.clear();
});

afterEach(() => {
    jest.useRealTimers();
    resetUpdateStatus();
});

describe('update preview', () => {
    it('caches the notes of the previewed version', () => {
        preview.available('1.2.3');

        expect(getUpdateStatus()).toMatchObject({ phase: 'available' });
        expect(readCachedReleaseNotes()).toEqual({
            version: '1.2.3',
            releaseNotes: '预览用的更新说明。',
        });
    });

    // Regression: the simulated download used to report a fresh 9.9.9 payload,
    // so previewing a custom version silently reset the chip to the constant.
    it('keeps the previewed version through the simulated download', () => {
        preview.available('1.2.3');
        preview.download();
        jest.advanceTimersByTime(30_000);

        const status = getUpdateStatus();
        expect(status.phase).toBe('downloaded');
        expect(status.phase === 'downloaded' ? status.info.version : undefined).toBe('1.2.3');
    });

    it('uses the total passed to progress() for a differential download', () => {
        preview.available('1.2.3');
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
        preview.available('1.2.3');
        preview.installFailed('预览：模拟安装失败');

        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'install',
            message: '预览：模拟安装失败',
        });
    });

    it('retries a failed download', () => {
        preview.available('1.2.3');
        preview.failed();
        preview.progress(10);

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            progress: { percent: 10 },
        });
    });
});
