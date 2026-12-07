import * as React from 'react';
import type { UpdateInfoPayload, UpdateProgressPayload } from '../../main/ipc/type';

/**
 * The update pipeline the renderer draws. Kept outside React (and outside the
 * Redux root) so a progress tick re-renders the title-bar chip alone instead of
 * the whole window.
 */
export type UpdateStatus =
    | { phase: 'idle' }
    | { phase: 'available'; info: UpdateInfoPayload; dialogOpen: boolean }
    | { phase: 'downloading'; info: UpdateInfoPayload; progress: UpdateProgressPayload }
    | { phase: 'downloaded'; info: UpdateInfoPayload }
    | { phase: 'installing'; info: UpdateInfoPayload }
    | {
          phase: 'error';
          info: UpdateInfoPayload;
          failedPhase: 'download' | 'install';
          message: string;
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
    };
    emit();
    return true;
}

export function reportProgress(progress: UpdateProgressPayload): void {
    if (status.phase !== 'downloading') {
        return;
    }

    status = { ...status, progress: { ...progress } };
    emit();
}

export function reportDownloaded(info: UpdateInfoPayload): void {
    if (status.phase === 'downloading' || status.phase === 'available') {
        status = { phase: 'downloaded', info };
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
    };
    emit();
    return true;
}

export function requestInstall(): boolean {
    if (
        status.phase !== 'downloaded' &&
        !(status.phase === 'error' && status.failedPhase === 'install')
    ) {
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

/** Test and development-preview support: each suite starts from a fresh pipeline. */
export function resetUpdateStatus(): void {
    status = { phase: 'idle' };
    emit();
}
