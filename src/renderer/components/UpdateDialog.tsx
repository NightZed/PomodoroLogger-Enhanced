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

export interface UpdateDialogProps {
    /** The pending update; `undefined` keeps the dialog closed. */
    info?: UpdateInfoPayload;
    /**
     * Whether the footer offers the Download button. Automatic download starts
     * from the controller as soon as the release is found, so the button would
     * be dead; the dialog then only explains and links to the release page.
     */
    showDownload?: boolean;
    onDownload: () => void;
    onDismiss: () => void;
}

/**
 * The "an update is available" dialog.
 *
 * Not built on `feedback.confirm`: that channel renders a narrow, icon-led
 * column meant for one sentence, and a release note is a document. Here the
 * dialog owns its width, the notes get their own typography (`ReleaseNotes`)
 * and scroll on their own, so a 30-entry changelog never stretches the panel
 * past the window.
 */
export const UpdateDialog: React.FC<UpdateDialogProps> = ({
    info,
    showDownload = true,
    onDownload,
    onDismiss,
}) => {
    // Subscribes to language changes; FEEDBACK_MESSAGES reads the active one.
    useI18n();
    const { update } = FEEDBACK_MESSAGES;
    const notes = info?.releaseNotes
        ? stripVersionHeading(info.releaseNotes, info.version)
        : undefined;

    return (
        <AppModal
            open={info !== undefined}
            title={
                <DialogTitle>
                    <span>{update.availableTitle(info?.version ?? '')}</span>
                    <DialogSubtitle>{update.currentVersion(pkg.version)}</DialogSubtitle>
                </DialogTitle>
            }
            width={UPDATE_DIALOG_WIDTH}
            centered
            destroyOnHidden
            getContainer={getPopupContainer}
            onCancel={onDismiss}
            footer={
                <DialogFooter>
                    <Button onClick={onDismiss}>{update.later}</Button>
                    <FooterActions>
                        <Button
                            type="link"
                            onClick={() => window.api.openExternal(ALL_RELEASES_URL)}
                        >
                            {update.downloadFromGithub}
                        </Button>
                        {showDownload && (
                            <Button type="primary" onClick={onDownload}>
                                {update.download}
                            </Button>
                        )}
                    </FooterActions>
                </DialogFooter>
            }
        >
            {notes ? (
                <ReleaseNotes notes={notes} label={update.releaseNotesTitle} />
            ) : (
                <EmptyNotes>{update.noReleaseNotes}</EmptyNotes>
            )}
        </AppModal>
    );
};

const EmptyNotes = styled.p`
    margin: 0;
    color: var(--pl-text-secondary);
`;

const FooterActions = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;
