import type { UpdateInfoPayload } from '../../main/ipc/type';
import { requestWindowAttention } from './feedback/attention';
import { requestUpdateDownload } from './updateCommands';
import { cacheReleaseNotes } from './updateNotesCache';
import { beginDownload, openUpdateDialog, reportAvailable } from './updateStatus';

const PROMPTED_VERSION_KEY = 'pl-update-prompted-version';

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
export function startDownload(): void {
    if (beginDownload()) {
        requestUpdateDownload();
    }
}

/**
 * What the renderer does when a check finds a release: cache the notes, show
 * them once per version, and start the background download when enabled.
 *
 * Shared by the IPC handler and the development preview, so the previewed flow
 * cannot drift from the real one. `autoDownload` is a parameter rather than a
 * store read: the update pipeline deliberately lives outside Redux, and the
 * preview gets the current value through `setAutoDownloadEnabled`.
 */
export function handleUpdateAvailable(info: UpdateInfoPayload, autoDownload: boolean): boolean {
    // Cache before anything can reject: the What's New dialog must show this
    // version's notes even when a download of the same version is running.
    cacheReleaseNotes(info);

    if (!reportAvailable(info)) {
        return false;
    }

    if (shouldPrompt(info.version)) {
        markPrompted(info.version);
        openUpdateDialog();
        requestWindowAttention('confirm');
    }

    // After `openUpdateDialog` on purpose: `beginDownload` carries `dialogOpen`
    // into the downloading phase, which is what keeps the notes on screen
    // while the download runs.
    if (autoDownload) {
        startDownload();
    }

    return true;
}

let autoDownloadEnabled = false;

/**
 * Mirrors the setting `Application` derives for `UpdateController`. The
 * development preview reads it so its automatic download starts exactly when
 * the real event would.
 */
export function setAutoDownloadEnabled(enabled: boolean): void {
    autoDownloadEnabled = enabled;
}

export function isAutoDownloadEnabled(): boolean {
    return autoDownloadEnabled;
}
