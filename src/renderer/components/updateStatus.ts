import * as React from 'react';
import type {
    UpdateInfoPayload,
    UpdateProgressPayload,
    UpdateStatePayload,
} from '../../main/ipc/type';

/**
 * The update pipeline the renderer draws. Kept outside React (and outside the
 * Redux root) so a progress tick re-renders the title-bar chip alone instead of
 * the whole window.
 */
export type UpdateStatus =
    | { phase: 'idle' }
    | { phase: 'available'; info: UpdateInfoPayload; dialogOpen: boolean }
    | { phase: 'downloading'; info: UpdateInfoPayload; progress: UpdateProgressPayload }
    | { phase: 'downloaded'; info: UpdateInfoPayload; confirmOpen: boolean }
    | { phase: 'installing'; info: UpdateInfoPayload }
    | {
          phase: 'error';
          info: UpdateInfoPayload;
          failedPhase: 'download' | 'install';
          message: string;
          confirmOpen: boolean;
          /**
           * False until the error notice has been shown. A snapshot restored
           * after a reload sets it to true: the user already saw that notice,
           * and showing it again would also pull the window out of the mini
           * strip or the tray.
           */
          notified: boolean;
      };

const EMPTY_PROGRESS: UpdateProgressPayload = {
    percent: 0,
    bytesPerSecond: 0,
    transferred: 0,
    total: 0,
};

let status: UpdateStatus = { phase: 'idle' };
const listeners = new Set<() => void>();

function emit(): void {
    for (const listener of listeners) {
        listener();
    }
}

export function getUpdateStatus(): UpdateStatus {
    return status;
}

export function subscribeUpdateStatus(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Subscribes a component to the update pipeline; only this leaf re-renders. */
export function useUpdateStatus(): UpdateStatus {
    return React.useSyncExternalStore(subscribeUpdateStatus, getUpdateStatus, getUpdateStatus);
}

export function reportAvailable(info: UpdateInfoPayload): boolean {
    if (
        status.phase === 'downloading' ||
        status.phase === 'downloaded' ||
        status.phase === 'installing'
    ) {
        return false;
    }

    status = {
        phase: 'available',
        info,
        dialogOpen: status.phase === 'available' ? status.dialogOpen : false,
    };
    emit();
    return true;
}

export function beginDownload(): boolean {
    if (status.phase !== 'available' && !isDownloadRetry(status)) {
        return false;
    }

    status = { phase: 'downloading', info: status.info, progress: { ...EMPTY_PROGRESS } };
    emit();
    return true;
}

/** A download failure can be retried; an install failure goes through install. */
function isDownloadRetry(
    status: UpdateStatus
): status is Extract<UpdateStatus, { phase: 'error' }> {
    return status.phase === 'error' && status.failedPhase === 'download';
}

export function reportDownloadError(message: string): boolean {
    if (status.phase !== 'downloading' && status.phase !== 'available') {
        return false;
    }

    status = {
        phase: 'error',
        info: status.info,
        failedPhase: 'download',
        message,
        confirmOpen: false,
        notified: false,
    };
    emit();
    return true;
}

export function reportProgress(progress: UpdateProgressPayload): void {
    if (status.phase !== 'downloading') {
        return;
    }

    // A queued event can land after the snapshot a reload restored; the
    // snapshot is the newer value, so a lower percentage on the same total is
    // stale and must not pull the bar backwards.
    if (progress.total === status.progress.total && progress.percent < status.progress.percent) {
        return;
    }

    status = { ...status, progress: { ...progress } };
    emit();
}

export function reportDownloaded(info: UpdateInfoPayload): void {
    if (status.phase === 'downloading' || status.phase === 'available') {
        status = { phase: 'downloaded', info, confirmOpen: false };
        emit();
    }
}

export function reportInstallError(message: string): boolean {
    if (status.phase !== 'downloaded' && status.phase !== 'installing') {
        return false;
    }

    status = {
        phase: 'error',
        info: status.info,
        failedPhase: 'install',
        message,
        confirmOpen: false,
        notified: false,
    };
    emit();
    return true;
}

/** Opens the confirmation before an install that restarts the app. */
export function openInstallConfirm(): void {
    if (!canInstall(status) || status.confirmOpen) {
        return;
    }

    const current = status;
    status = { ...current, confirmOpen: true };
    emit();
}

/** Dismisses the install confirmation without touching the finished update. */
export function closeInstallConfirm(): void {
    if (!isInstallPrompting(status)) {
        return;
    }

    const current = status;
    status = { ...current, confirmOpen: false };
    emit();
}

/** Whether the install confirmation should be on screen. */
export function isInstallPrompting(
    status: UpdateStatus
): status is Extract<UpdateStatus, { phase: 'downloaded' | 'error' }> {
    return canInstall(status) && status.confirmOpen;
}

function canInstall(
    status: UpdateStatus
): status is Extract<UpdateStatus, { phase: 'downloaded' | 'error' }> {
    return (
        status.phase === 'downloaded' ||
        (status.phase === 'error' && status.failedPhase === 'install')
    );
}

export function requestInstall(): boolean {
    if (!canInstall(status)) {
        return false;
    }

    status = { phase: 'installing', info: status.info };
    emit();
    return true;
}

export function openUpdateDialog(): void {
    if (status.phase !== 'available' || status.dialogOpen) {
        return;
    }

    status = { ...status, dialogOpen: true };
    emit();
}

export function closeUpdateDialog(): void {
    if (status.phase !== 'available' || !status.dialogOpen) {
        return;
    }

    status = { ...status, dialogOpen: false };
    emit();
}

/**
 * Applies the main process snapshot after a reload.
 *
 * Only an idle store takes it: the event subscription is registered before the
 * snapshot request, so an event that already arrived is newer than the
 * snapshot it raced. The snapshot carries no UI state, so the dialog and the
 * install confirmation always come back closed — a reload must not open a
 * window on its own.
 */
export function restoreUpdateStatus(snapshot: UpdateStatePayload | null): boolean {
    if (snapshot === null || status.phase !== 'idle') {
        return false;
    }

    switch (snapshot.phase) {
        case 'available':
            status = { phase: 'available', info: snapshot.info, dialogOpen: false };
            break;
        case 'downloading':
            status = {
                phase: 'downloading',
                info: snapshot.info,
                progress: { ...snapshot.progress },
            };
            break;
        case 'downloaded':
            status = { phase: 'downloaded', info: snapshot.info, confirmOpen: false };
            break;
        case 'error':
            status = {
                phase: 'error',
                info: snapshot.info,
                failedPhase: snapshot.failedPhase,
                message: snapshot.message,
                confirmOpen: false,
                // The failure notice already reached the user before the
                // reload; the restored chip is the reminder, not a new alert.
                notified: true,
            };
            break;
    }

    emit();
    return true;
}

/** Test and development-preview support: each suite starts from a fresh pipeline. */
export function resetUpdateStatus(): void {
    status = { phase: 'idle' };
    emit();
}
