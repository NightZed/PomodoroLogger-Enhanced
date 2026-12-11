import * as React from 'react';
import type { UpdateErrorPayload } from '../../main/ipc/type';
import { feedback, FEEDBACK_MESSAGES } from './feedback';
import { requestWindowAttention } from './feedback/attention';
import { cacheReleaseNotes } from './updateNotesCache';
import { ALL_RELEASES_URL } from '../../shared/links';
import { requestUpdateDownload, requestUpdateInstall } from './updateCommands';
import { UpdateDialog } from './UpdateDialog';
import {
    beginDownload,
    canBeginDownload,
    closeInstallConfirm,
    closeUpdateDialog,
    getUpdateStatus,
    openUpdateDialog,
    reportAvailable,
    reportDownloaded,
    reportDownloadError,
    reportInstallError,
    reportProgress,
    isInstallPrompting,
    requestInstall,
    restoreUpdateStatus,
    useUpdateStatus,
} from './updateStatus';

const ERROR_NOTIFICATION_KEY = 'update-error';
const PROMPTED_VERSION_KEY = 'pl-update-prompted-version';

/**
 * One notice per failed phase, with the manual download route. The message is
 * the main process's (a check timeout, a stalled connection, a missing
 * artifact); the log folder holds the rest.
 */
function showErrorNotice(payload: UpdateErrorPayload): void {
    const { update } = FEEDBACK_MESSAGES;
    const phase =
        payload.phase === 'download'
            ? update.phase.download
            : payload.phase === 'install'
              ? update.phase.install
              : update.phase.check;

    feedback.notice({
        key: ERROR_NOTIFICATION_KEY,
        kind: 'error',
        title: update.failed(phase),
        description: (
            <div>
                <div style={{ marginBottom: 4 }}>{payload.message}</div>
                <div>
                    {update.manualDownloadHint}{' '}
                    <a href={ALL_RELEASES_URL} target="_blank" rel="noreferrer">
                        {ALL_RELEASES_URL}
                    </a>
                </div>
            </div>
        ),
    });
}

/** The release notes are shown once per version, not once per launch. */
function shouldPrompt(version: string): boolean {
    try {
        return window.localStorage.getItem(PROMPTED_VERSION_KEY) !== version;
    } catch (e) {
        return true;
    }
}

function markPrompted(version: string): void {
    try {
        window.localStorage.setItem(PROMPTED_VERSION_KEY, version);
    } catch (e) {
        // A private/storage-disabled profile just sees the dialog again next launch.
    }
}

/** Starts a download the store still allows, and tells the main process. */
function startDownload(): void {
    if (beginDownload()) {
        requestUpdateDownload();
    }
}

export interface UpdateControllerProps {
    /** The window is in the tray; a completed download has no chip to show. */
    inTray?: boolean;
    /** The window is the mini strip; same as the tray for the completed chip. */
    minimize?: boolean;
    /** Whether a system notification is allowed at all. */
    desktopNotification?: boolean;
    /** Start the download as soon as a release is found; install stays manual. */
    autoDownload: boolean;
}

/**
 * Bridges the update events of the main process into the update store.
 *
 * The chip (`UpdateChip`) is the persistent status; this component owns the
 * decisions and the side effects that need a dialog, a notice or the OS:
 * the release-notes dialog, the failure notice, the install confirmation, the
 * background download and the completion notification. It stays mounted in
 * every window mode, so the events keep arriving while the window is in the
 * mini strip or the tray.
 */
export const UpdateController: React.FC<UpdateControllerProps> = ({
    inTray = false,
    minimize = false,
    desktopNotification = true,
    autoDownload,
}) => {
    const status = useUpdateStatus();
    /**
     * Whether this controller owns an open failure notice. Kept in a ref so a
     * check failure shown directly and a download/install failure shown by the
     * state effect share one close path.
     */
    const errorNoticeOpen = React.useRef(false);

    /**
     * The IPC handlers are registered once. These flags decide whether a
     * completed download gets a system notification, so keep their latest
     * values in a ref instead of re-subscribing on every mode change.
     */
    const hiddenRef = React.useRef({ inTray, minimize, desktopNotification });
    React.useEffect(() => {
        hiddenRef.current = { inTray, minimize, desktopNotification };
    }, [inTray, minimize, desktopNotification]);

    /**
     * Read when a release arrives, so flipping the setting takes effect
     * immediately without re-subscribing the IPC handlers.
     */
    const autoDownloadRef = React.useRef(autoDownload);
    React.useEffect(() => {
        autoDownloadRef.current = autoDownload;
    }, [autoDownload]);

    React.useEffect(() => {
        const unsubscribers = [
            window.api.onUpdateAvailable((info) => {
                // Cache before anything can reject: the What's New dialog must
                // show this version's notes even when a download of the same
                // version is already running.
                cacheReleaseNotes(info);

                if (!reportAvailable(info)) {
                    return;
                }

                if (shouldPrompt(info.version)) {
                    markPrompted(info.version);
                    openUpdateDialog();
                    requestWindowAttention('confirm');
                }

                // After `openUpdateDialog` on purpose: `beginDownload` carries
                // `dialogOpen` into the downloading phase, which is what keeps
                // the notes on screen while the download runs.
                if (autoDownloadRef.current) {
                    startDownload();
                }
            }),
            // The running version's notes: "up to date" is the most common
            // result, and it is the only way What's New has something to show.
            window.api.onUpdateNotAvailable((info) => cacheReleaseNotes(info)),
            window.api.onUpdateProgress((progress) => reportProgress(progress)),
            window.api.onUpdateDownloaded((info) => {
                reportDownloaded(info);

                const hidden = hiddenRef.current;
                if (hidden.inTray || hidden.minimize) {
                    if (hidden.desktopNotification) {
                        window.api.notify(
                            FEEDBACK_MESSAGES.update.downloaded,
                            FEEDBACK_MESSAGES.update.downloadedDescription
                        );
                    } else {
                        // Notifications are off, so the chip is the only entry
                        // point left; bring the window back instead of letting
                        // the finished download go unnoticed.
                        requestWindowAttention('confirm');
                    }
                }
            }),
            window.api.onUpdateError((payload) => {
                if (payload?.skipped) {
                    // Not a failure: the page that asked for the check reports
                    // it itself (see AutoUpdater.checkUpdate).
                    return;
                }

                if (payload.phase === 'download') {
                    if (!reportDownloadError(payload.message)) {
                        // A failure whose update state was lost (a renderer
                        // reload) still owes the user the message.
                        showErrorNotice(payload);
                        errorNoticeOpen.current = true;
                    }
                    return;
                }

                if (payload.phase === 'install') {
                    if (!reportInstallError(payload.message)) {
                        showErrorNotice(payload);
                        errorNoticeOpen.current = true;
                    }
                    return;
                }

                // A check failure is the Settings page's concern; the chip stays
                // away and this notice carries the reason.
                showErrorNotice(payload);
                errorNoticeOpen.current = true;
            }),
        ];

        let cancelled = false;
        // The subscription above runs first on purpose: an event that arrives
        // before the snapshot resolves is newer than the snapshot it raced, and
        // `restoreUpdateStatus` refuses to overwrite a live state.
        window.api
            .updateState()
            .then((snapshot) => {
                if (cancelled || !restoreUpdateStatus(snapshot)) {
                    return;
                }

                // A reload during the check leaves the main process holding an
                // un-started update. Without this the background download would
                // wait until the next launch; do not reopen the notes either,
                // a reload is silent. Only `available` starts a download: the
                // other phases either already run or are waiting for the user.
                if (autoDownloadRef.current && getUpdateStatus().phase === 'available') {
                    startDownload();
                }
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
            for (const unsubscribe of unsubscribers) {
                unsubscribe();
            }
        };
    }, []);

    const errorMessage = status.phase === 'error' ? status.message : '';
    const errorFailedPhase = status.phase === 'error' ? status.failedPhase : undefined;
    // A failure restored from the snapshot was already reported before the
    // reload. Showing it again would also pull the window back from mini/tray.
    const errorNotified = status.phase === 'error' ? status.notified : true;
    React.useEffect(() => {
        if (status.phase === 'error' && errorFailedPhase !== undefined && !errorNotified) {
            showErrorNotice({
                phase: errorFailedPhase,
                message: errorMessage,
            });
            errorNoticeOpen.current = true;
            return;
        }

        if (errorNoticeOpen.current) {
            feedback.closeNotice(ERROR_NOTIFICATION_KEY);
            errorNoticeOpen.current = false;
        }
    }, [status.phase, errorFailedPhase, errorMessage, errorNotified]);

    const installPrompting = isInstallPrompting(status);
    const installConfirmShown = React.useRef(false);
    React.useEffect(() => {
        if (!installPrompting) {
            installConfirmShown.current = false;
            return;
        }

        if (installConfirmShown.current) {
            return;
        }

        installConfirmShown.current = true;
        if (errorNoticeOpen.current) {
            // The confirmation has its own overlay; leaving the error notice
            // above it would hide the warning the user has to read.
            feedback.closeNotice(ERROR_NOTIFICATION_KEY);
            errorNoticeOpen.current = false;
        }
        const { update } = FEEDBACK_MESSAGES;
        feedback.confirm({
            kind: 'warning',
            title: update.installConfirmTitle,
            content: update.installConfirmDescription,
            okText: update.restartAndInstall,
            onOk: () => {
                if (!requestInstall()) {
                    closeInstallConfirm();
                }
            },
            onCancel: closeInstallConfirm,
        });
    }, [installPrompting]);

    const installStarted = React.useRef(false);
    React.useEffect(() => {
        if (status.phase !== 'installing') {
            installStarted.current = false;
            return;
        }

        if (installStarted.current) {
            return;
        }

        installStarted.current = true;
        requestUpdateInstall();
    }, [status.phase]);

    const dialogInfo = status.phase !== 'idle' && status.dialogOpen ? status.info : undefined;

    return (
        <UpdateDialog
            info={dialogInfo}
            // Tied to whether a download could actually start, not to the
            // setting: turning the setting off mid-download must not bring
            // back a button whose click `beginDownload` refuses.
            showDownload={canBeginDownload(status)}
            onDownload={startDownload}
            onDismiss={closeUpdateDialog}
        />
    );
};
