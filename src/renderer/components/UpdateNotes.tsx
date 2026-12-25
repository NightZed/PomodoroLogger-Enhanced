import * as React from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import pkg from '../../../package.json';
import { ALL_RELEASES_URL } from '../../shared/links';
import type { UpdateInfoPayload } from '../../main/ipc/type';
import { AppModal } from './AppModal';
import { getPopupContainer } from './popupLayer';
import { FEEDBACK_MESSAGES } from './feedback';
import { useI18n } from '../i18n';
import {
    DialogFooter,
    DialogSubtitle,
    DialogTitle,
    ReleaseNotes,
    stripVersionHeading,
    UPDATE_DIALOG_WIDTH,
} from './releaseNotes';
import type { CachedReleaseNotes } from './updateNotesCache';
import { readCachedReleaseNotes, toCachedReleaseNotes } from './updateNotesCache';

export interface UpdateNotesDialogProps {
    open: boolean;
    onClose: () => void;
}

/**
 * "What's new": the release notes of the version the last check saw.
 *
 * Reads the local cache, so it opens instantly and works offline. There is no
 * history here on purpose -- the cache holds one version, and the release page
 * is one click away for everything else.
 */
export const UpdateNotesDialog: React.FC<UpdateNotesDialogProps> = ({ open, onClose }) => {
    // Subscribes to language changes; FEEDBACK_MESSAGES reads the active one.
    useI18n();
    const { update } = FEEDBACK_MESSAGES;
    const [cached, setCached] = React.useState<CachedReleaseNotes | null>(null);

    React.useEffect(() => {
        if (!open) {
            return;
        }

        setCached(readCachedReleaseNotes());

        // A check can still be in flight when the dialog opens (the About pane
        // starts one on entry). Fill an empty page when its answer lands, but
        // never swap out notes the user is already reading.
        const fill = (info: UpdateInfoPayload) =>
            setCached((current) => current ?? toCachedReleaseNotes(info));
        const unsubscribers = [
            window.api.onUpdateAvailable(fill),
            window.api.onUpdateNotAvailable(fill),
        ];

        return () => {
            for (const unsubscribe of unsubscribers) {
                unsubscribe();
            }
        };
    }, [open]);

    const notes =
        cached?.releaseNotes === undefined
            ? undefined
            : stripVersionHeading(cached.releaseNotes, cached.version);

    return (
        <AppModal
            open={open}
            title={
                <DialogTitle>
                    <span>{update.notesTitle}</span>
                    {cached && (
                        <DialogSubtitle>
                            <span>{`v${cached.version}`}</span>
                            {cached.version === pkg.version && (
                                <CurrentTag>{update.notesCurrent}</CurrentTag>
                            )}
                        </DialogSubtitle>
                    )}
                </DialogTitle>
            }
            width={UPDATE_DIALOG_WIDTH}
            centered
            destroyOnHidden
            getContainer={getPopupContainer}
            onCancel={onClose}
            footer={
                <NotesFooter>
                    <Button type="link" onClick={() => window.api.openExternal(ALL_RELEASES_URL)}>
                        {update.notesFull}
                    </Button>
                </NotesFooter>
            }
        >
            {!cached ? (
                <EmptyState>
                    <p>{update.notesEmpty}</p>
                    <p>{update.notesEmptyHint}</p>
                </EmptyState>
            ) : notes ? (
                <ReleaseNotes notes={notes} label={update.releaseNotesTitle} />
            ) : (
                <EmptyState>
                    <p>{update.noReleaseNotes}</p>
                </EmptyState>
            )}
        </AppModal>
    );
};

const NotesFooter = styled(DialogFooter)`
    justify-content: flex-end;
`;

const CurrentTag = styled.span`
    padding: 0 6px;
    border-radius: 999px;
    background: var(--pl-primary-soft, rgba(0, 0, 0, 0.06));
    color: var(--pl-primary);
    font-size: 11px;
    line-height: 16px;
`;

const EmptyState = styled.div`
    margin: 0;
    color: var(--pl-text-secondary);

    p {
        margin: 0;
    }

    p + p {
        margin-top: 4px;
        font-size: 12px;
    }
`;
