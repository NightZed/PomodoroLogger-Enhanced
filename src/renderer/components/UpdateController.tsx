import * as React from 'react';
import { Button } from 'antd';
import type { UpdateErrorPayload, UpdateInfoPayload } from '../../main/ipc/type';
import { feedback, FEEDBACK_MESSAGES } from './feedback';
import { requestWindowAttention } from './feedback/attention';
import { RELEASE_PAGE, UpdateDialog } from './UpdateDialog';

// Fixed keys keep repeated events from stacking up identical notices.
const ERROR_NOTIFICATION_KEY = 'update-error';
const PROGRESS_NOTIFICATION_KEY = 'update-progress';
const DOWNLOADED_NOTIFICATION_KEY = 'update-downloaded';

/**
 * Bridges the update events of the main process into the renderer.
 *
 * The whole pipeline reports through the same two channels: the background
 * phases (progress / downloaded / failed) as notices in the top right, the two
 * decisions as dialogs -- the "an update is available" one is `UpdateDialog`
 * (it has a document to show), the install acknowledgement stays a `feedback`
 * alert (one sentence, one button).
 */
export class UpdateController extends React.Component<unknown, { pending?: UpdateInfoPayload }> {
    state: { pending?: UpdateInfoPayload } = {};

    private unsubscribers: Array<() => void> = [];

    componentDidMount() {
        this.unsubscribers.push(
            window.api.onUpdateAvailable((info) => this.notifyAvailable(info)),
            window.api.onUpdateDownloaded(() => {
                feedback.closeNotice(PROGRESS_NOTIFICATION_KEY);
                this.notifyDownloaded();
            }),
            window.api.onUpdateProgress((info) => {
                feedback.notice({
                    key: PROGRESS_NOTIFICATION_KEY,
                    kind: 'info',
                    title: FEEDBACK_MESSAGES.update.downloading,
                    description: `${Math.round(info.percent)}%`,
                });
            }),
            window.api.onUpdateError((payload) => this.onUpdateError(payload))
        );
    }

    componentWillUnmount() {
        for (const unsubscribe of this.unsubscribers) {
            unsubscribe();
        }
        this.unsubscribers = [];
    }

    onUpdateError = (payload: UpdateErrorPayload) => {
        if (payload?.skipped) {
            // Not a failure: the page that asked for the check reports it
            // itself (see AutoUpdater.checkUpdate), so the app wide notice
            // would only duplicate it.
            return;
        }

        const { update } = FEEDBACK_MESSAGES;
        const phase =
            payload?.phase === 'download'
                ? update.phase.download
                : payload?.phase === 'install'
                  ? update.phase.install
                  : update.phase.check;
        feedback.closeNotice(PROGRESS_NOTIFICATION_KEY);
        feedback.notice({
            key: ERROR_NOTIFICATION_KEY,
            kind: 'error',
            title: update.failed(phase),
            description: (
                <div>
                    <div style={{ marginBottom: 4 }}>{payload?.message}</div>
                    <div>
                        {update.manualDownloadHint}{' '}
                        <a href={RELEASE_PAGE} target="_blank" rel="noreferrer">
                            {RELEASE_PAGE}
                        </a>
                    </div>
                </div>
            ),
        });
    };

    /**
     * Opens the update dialog. The window is recovered before the dialog is
     * mounted for the same reason `feedback.confirm` does it: the mini strip
     * hides `.ant-modal-root` entirely, so the dialog has to bring the normal
     * window back with it.
     */
    notifyAvailable = (info: UpdateInfoPayload) => {
        requestWindowAttention('confirm');
        this.setState({ pending: info });
    };

    onDownload = () => {
        this.setState({ pending: undefined });
        window.api.downloadUpdate();
    };

    /** Cancel: closes the dialog without downloading. */
    onDismiss = () => {
        this.setState({ pending: undefined });
    };

    notifyDownloaded = () => {
        const { update } = FEEDBACK_MESSAGES;
        feedback.notice({
            key: DOWNLOADED_NOTIFICATION_KEY,
            kind: 'success',
            title: update.downloaded,
            description: update.downloadedDescription,
            actions: (
                <Button type="primary" size="small" onClick={this.onInstallNow}>
                    {update.restartAndInstall}
                </Button>
            ),
        });
    };

    onInstallNow = () => {
        const { update } = FEEDBACK_MESSAGES;
        feedback.closeNotice(DOWNLOADED_NOTIFICATION_KEY);
        // Explain what is about to happen; the NSIS installer takes over (with its
        // native progress banner) right after the app quits, and the dialog is
        // dismissed along with the process. The OK button stays available so this
        // dialog can still be closed during development, where the install request
        // is only logged.
        feedback.alert({
            kind: 'info',
            title: update.installing,
            content: update.installingDescription,
        });
        setTimeout(() => {
            window.api.installUpdate();
        }, 1500);
    };

    render() {
        return (
            <UpdateDialog
                info={this.state.pending}
                onDownload={this.onDownload}
                onDismiss={this.onDismiss}
            />
        );
    }
}
