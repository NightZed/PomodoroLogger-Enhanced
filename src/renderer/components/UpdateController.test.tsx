import * as React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import type {
    UpdateErrorPayload,
    UpdateInfoPayload,
    UpdateProgressPayload,
} from '../../main/ipc/type';
import { UpdateController } from './UpdateController';
import { setWindowAttentionHandler } from './feedback/attention';
import { FeedbackContextBridge } from './feedback/Feedback';
import { getPopupContainer, POPUP_CONTAINER_ID } from './popupLayer';
import {
    beginDownload,
    getUpdateStatus,
    openInstallConfirm,
    reportAvailable,
    reportDownloaded,
    reportInstallError,
    resetUpdateStatus,
} from './updateStatus';
import { readCachedReleaseNotes } from './updateNotesCache';

const originalApi = (window as any).api;

let reportAvailableEvent: (info: UpdateInfoPayload) => void = () => {};
let reportNotAvailableEvent: (info: UpdateInfoPayload) => void = () => {};
let reportProgressEvent: (progress: UpdateProgressPayload) => void = () => {};
let reportDownloadedEvent: (info: UpdateInfoPayload) => void = () => {};
let reportErrorEvent: (payload: UpdateErrorPayload) => void = () => {};

const downloadUpdate = jest.fn();
const installUpdate = jest.fn();
const notify = jest.fn();
const updateState = jest.fn();

beforeEach(() => {
    resetUpdateStatus();
    window.localStorage.clear();
    downloadUpdate.mockReset();
    installUpdate.mockReset();
    notify.mockReset();
    updateState.mockReset();
    updateState.mockResolvedValue(null);
    (window as any).api = {
        onUpdateAvailable: (handler: (info: UpdateInfoPayload) => void) => {
            reportAvailableEvent = handler;
            return () => {};
        },
        onUpdateNotAvailable: (handler: (info: UpdateInfoPayload) => void) => {
            reportNotAvailableEvent = handler;
            return () => {};
        },
        onUpdateProgress: (handler: (progress: UpdateProgressPayload) => void) => {
            reportProgressEvent = handler;
            return () => {};
        },
        onUpdateDownloaded: (handler: (info: UpdateInfoPayload) => void) => {
            reportDownloadedEvent = handler;
            return () => {};
        },
        onUpdateError: (handler: (payload: UpdateErrorPayload) => void) => {
            reportErrorEvent = handler;
            return () => {};
        },
        downloadUpdate,
        installUpdate,
        notify,
        updateState,
        openExternal: jest.fn(),
    };
});

afterEach(() => {
    (window as any).api = originalApi;
});

const baseProps = {
    inTray: false,
    minimize: false,
    desktopNotification: true,
    autoDownload: false,
};

const announce = (info: UpdateInfoPayload) => act(() => reportAvailableEvent(info));
const upToDate = (info: UpdateInfoPayload) => act(() => reportNotAvailableEvent(info));
const progress = (next: UpdateProgressPayload) => act(() => reportProgressEvent(next));
const downloaded = (info: UpdateInfoPayload) => act(() => reportDownloadedEvent(info));
const failed = (payload: UpdateErrorPayload) => act(() => reportErrorEvent(payload));

const renderController = (overrides: Partial<typeof baseProps> = {}) =>
    render(<UpdateController {...baseProps} {...overrides} />);

/**
 * The notice/alert channels need the real Ant Design feedback context. The
 * dialog tests above do not, so they keep the lighter render.
 */
const renderWithFeedback = (overrides: Partial<typeof baseProps> = {}) =>
    render(
        <ConfigProvider getPopupContainer={getPopupContainer}>
            <div id={POPUP_CONTAINER_ID} />
            <AntdApp component={false} notification={{ getContainer: getPopupContainer }}>
                <FeedbackContextBridge />
                <UpdateController {...baseProps} {...overrides} />
            </AntdApp>
        </ConfigProvider>
    );

describe('UpdateController', () => {
    it('caches the notes of the version the check found', () => {
        renderController();

        announce({ version: '1.2.3', releaseNotes: '### Features\n\n* 新增更新内容页' });

        expect(readCachedReleaseNotes()).toEqual({
            version: '1.2.3',
            releaseNotes: '### Features\n\n* 新增更新内容页',
        });
    });

    // Regression: "up to date" used to carry no notes, so the What's New dialog
    // had nothing to show for the version the user is actually running.
    it('caches the notes when the app is already up to date', () => {
        renderController();

        upToDate({ version: '1.2.3', releaseNotes: 'the notes of the running version' });

        expect(readCachedReleaseNotes()).toEqual({
            version: '1.2.3',
            releaseNotes: 'the notes of the running version',
        });
    });

    it('downloads a new version in the background when auto-download is on', () => {
        renderController({ autoDownload: true });

        announce({ version: '1.2.3', releaseNotes: '### Bug Fixes\n\n* 修复导出失败' });

        expect(downloadUpdate).toHaveBeenCalledTimes(1);
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            dialogOpen: true,
        });
        // The notes are still readable while the download runs; the dialog is
        // not the download entry point any more.
        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();

        downloaded({ version: '1.2.3' });

        expect(getUpdateStatus()).toMatchObject({ phase: 'downloaded', dialogOpen: true });
        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();
    });

    it('does not offer a download button while the download is already running', () => {
        const { rerender } = render(<UpdateController {...baseProps} autoDownload={true} />);
        announce({ version: '1.2.3' });

        // The user turns the setting off mid-download; the footer must not
        // grow a Download button that `beginDownload` would refuse.
        rerender(<UpdateController {...baseProps} autoDownload={false} />);

        expect(getUpdateStatus().phase).toBe('downloading');
        expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    });

    it('waits for the download button when auto-download is off', () => {
        renderController({ autoDownload: false });

        announce({ version: '1.2.3' });

        expect(downloadUpdate).not.toHaveBeenCalled();
        expect(getUpdateStatus()).toMatchObject({ phase: 'available', dialogOpen: true });
    });

    it('downloads silently for a version whose notes were already shown', () => {
        window.localStorage.setItem('pl-update-prompted-version', '1.2.3');
        renderController({ autoDownload: true });

        announce({ version: '1.2.3' });

        expect(downloadUpdate).toHaveBeenCalledTimes(1);
        // No dialog: the notes for this version were shown at an earlier launch.
        expect(getUpdateStatus()).toMatchObject({ phase: 'downloading', dialogOpen: false });
        expect(screen.queryByText('Version v1.2.3 is available')).toBeNull();
    });

    it('resumes a pending update a reload restored without a download', async () => {
        updateState.mockResolvedValue({ phase: 'available', info: { version: '1.2.3' } });

        renderController({ autoDownload: true });

        await waitFor(() => expect(downloadUpdate).toHaveBeenCalledTimes(1));
        expect(getUpdateStatus().phase).toBe('downloading');
    });

    it('leaves a restored pending update waiting when auto-download is off', async () => {
        updateState.mockResolvedValue({ phase: 'available', info: { version: '1.2.3' } });

        renderController({ autoDownload: false });

        await waitFor(() => expect(getUpdateStatus().phase).toBe('available'));
        expect(downloadUpdate).not.toHaveBeenCalled();
    });

    it('restores the update the main process already holds', async () => {
        updateState.mockResolvedValue({
            phase: 'downloaded',
            info: { version: '1.2.3' },
        });

        // Auto-download on purpose: a finished download must not be restarted
        // by the reload, only a pending one (which is waiting to start) is.
        renderController({ autoDownload: true });

        await waitFor(() => expect(getUpdateStatus().phase).toBe('downloaded'));
        expect(downloadUpdate).not.toHaveBeenCalled();
        // The restored chip is silent: a reload must not reopen the install
        // confirmation or the release notes on its own.
        expect(screen.queryByText('Restart and install the update?')).toBeNull();
    });

    it('keeps an event that arrived before the snapshot', async () => {
        let resolveSnapshot: (value: unknown) => void = () => {};
        updateState.mockReturnValue(
            new Promise((resolve) => {
                resolveSnapshot = resolve;
            })
        );

        renderController();
        announce({ version: '1.2.3' });

        // The snapshot resolves after the event, so the state it carries is
        // older; the store must keep the event's phase.
        await act(async () => {
            resolveSnapshot({
                phase: 'downloading',
                info: { version: '1.2.3' },
                progress: { percent: 10, bytesPerSecond: 1, transferred: 10, total: 100 },
            });
            await Promise.resolve();
        });

        expect(getUpdateStatus().phase).toBe('available');
    });

    it('does not report a restored failure again', async () => {
        updateState.mockResolvedValue({
            phase: 'error',
            info: { version: '1.2.3' },
            failedPhase: 'download',
            message: 'network dropped',
        });

        renderWithFeedback();

        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(getUpdateStatus().phase).toBe('error');
        // Regression: re-opening the error notice after a reload also pulled
        // the window out of the mini strip or the tray.
        expect(screen.queryByText(/Update Download Failed/)).toBeNull();
    });

    it('opens the dialog when the main process reports an update', () => {
        renderController();
        expect(screen.queryByText(/is available/)).toBeNull();

        announce({ version: '1.2.3', releaseNotes: '### Bug Fixes\n\n* 修复导出失败' });

        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();
    });

    it('starts the download from the dialog and closes it', () => {
        renderController();
        announce({ version: '1.2.3' });

        fireEvent.click(screen.getByRole('button', { name: 'Download' }));

        expect(downloadUpdate).toHaveBeenCalledTimes(1);
        expect(getUpdateStatus()).toMatchObject({ phase: 'downloading', dialogOpen: false });
        expect(screen.queryByText('Version v1.2.3 is available')).toBeNull();
    });

    // Regression: every download-progress used to reopen the same top-right
    // notice, so closing it only lasted until the next tick. Progress now lives
    // in the chip and the notice channel is left to real errors.
    it('updates the chip state without opening a progress notice', () => {
        renderController();
        announce({ version: '1.2.3' });
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));

        progress({
            percent: 42,
            bytesPerSecond: 2_100_000,
            transferred: 42_500_000,
            total: 100_000_000,
        });

        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloading',
            progress: { percent: 42, bytesPerSecond: 2_100_000 },
        });
        expect(screen.queryByText('Downloading Update')).toBeNull();
    });

    it('notifies when a hidden window has finished downloading', () => {
        renderController({ inTray: true });
        announce({ version: '1.2.3' });

        downloaded({ version: '1.2.3' });

        expect(notify).toHaveBeenCalledWith(
            'Update Downloaded',
            'Restart now to install the update, or let it install automatically when you quit.'
        );
    });

    it('stays quiet when the window is visible', () => {
        renderController();
        announce({ version: '1.2.3' });

        downloaded({ version: '1.2.3' });

        expect(notify).not.toHaveBeenCalled();
    });

    it('recovers the window when notifications are off and the window is hidden', () => {
        const attention = jest.fn();
        setWindowAttentionHandler(attention);
        try {
            renderController({ inTray: true, desktopNotification: false });
            announce({ version: '1.2.3' });
            fireEvent.click(screen.getByRole('button', { name: 'Later' }));
            attention.mockClear();

            downloaded({ version: '1.2.3' });

            expect(notify).not.toHaveBeenCalled();
            expect(attention).toHaveBeenCalledWith('confirm');
        } finally {
            setWindowAttentionHandler(undefined);
        }
    });

    it('opens the release notes only once per version', () => {
        renderController();
        announce({ version: '1.2.3' });
        expect(screen.getByText('Version v1.2.3 is available')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Later' }));
        announce({ version: '1.2.3' });
        expect(screen.queryByText('Version v1.2.3 is available')).toBeNull();

        announce({ version: '1.2.4' });
        expect(screen.getByText('Version v1.2.4 is available')).toBeTruthy();
    });

    it('asks before restarting and installs as soon as it is confirmed', async () => {
        renderWithFeedback();

        act(() => {
            reportAvailable({ version: '1.2.3' });
            beginDownload();
            reportDownloaded({ version: '1.2.3' });
            openInstallConfirm();
        });

        expect(
            (await screen.findAllByText('Restart and install the update?')).length
        ).toBeGreaterThan(0);
        expect(screen.getByText(/unconfirmed pomodoro records will not be saved/i)).toBeTruthy();
        expect(installUpdate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Restart & Install' }));

        expect(installUpdate).toHaveBeenCalled();
    });

    it('keeps the finished update when the install prompt is cancelled', async () => {
        renderWithFeedback();

        act(() => {
            reportAvailable({ version: '1.2.3' });
            beginDownload();
            reportDownloaded({ version: '1.2.3' });
            openInstallConfirm();
        });

        await screen.findByRole('button', { name: 'Cancel' });
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(installUpdate).not.toHaveBeenCalled();
        expect(getUpdateStatus()).toMatchObject({
            phase: 'downloaded',
            confirmOpen: false,
        });
    });

    it('asks again after an install failure and closes the error notice', async () => {
        renderWithFeedback();

        act(() => {
            reportAvailable({ version: '1.2.3' });
            beginDownload();
            reportDownloaded({ version: '1.2.3' });
            reportInstallError('installer failed');
        });

        expect(await screen.findByText('Update Install Failed')).toBeTruthy();

        act(() => {
            openInstallConfirm();
        });

        expect(
            (await screen.findAllByText('Restart and install the update?')).length
        ).toBeGreaterThan(0);
        await waitFor(() => expect(screen.queryByText('Update Install Failed')).toBeNull());

        fireEvent.click(screen.getByRole('button', { name: 'Restart & Install' }));

        expect(installUpdate).toHaveBeenCalled();
        expect(getUpdateStatus().phase).toBe('installing');
    });

    it('shows a download failure and closes its notice when a retry starts', async () => {
        renderWithFeedback();
        announce({ version: '1.2.3' });
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));

        failed({ phase: 'download', message: 'network is unreachable' });

        expect(await screen.findByText('Update Download Failed')).toBeTruthy();
        expect(screen.getByText('network is unreachable')).toBeTruthy();
        expect(getUpdateStatus()).toMatchObject({
            phase: 'error',
            failedPhase: 'download',
        });

        act(() => {
            beginDownload();
        });

        await waitFor(() => expect(screen.queryByText('Update Download Failed')).toBeNull());
    });

    it('keeps a check failure out of the chip', async () => {
        renderWithFeedback();

        failed({ phase: 'check', message: 'offline' });

        expect(await screen.findByText('Update Check Failed')).toBeTruthy();
        expect(getUpdateStatus().phase).toBe('idle');
    });
});
