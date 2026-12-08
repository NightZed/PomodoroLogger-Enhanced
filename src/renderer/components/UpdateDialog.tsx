import * as React from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import pkg from '../../../package.json';
import type { UpdateInfoPayload } from '../../main/ipc/type';
import { AppModal } from './AppModal';
import { getPopupContainer } from './popupLayer';
import { FEEDBACK_MESSAGES } from './feedback';
import { useI18n } from '../i18n';
import formatMarkdown from './Kanban/Card/formatMarkdown';

/** The releases page: the manual download route, also linked from update errors. */
export const RELEASE_PAGE = 'https://github.com/NightZed/PomodoroLogger-Enhanced/releases';

/**
 * Wider than the feedback dialogs on purpose: those hold one sentence, this one
 * holds a release note. 680px fits a semantic-release entry (a list item plus
 * its commit link) on one line instead of wrapping it into three. Narrow
 * windows are capped by the global `.ant-modal { max-width: calc(100vw - 32px) }`.
 */
const UPDATE_DIALOG_WIDTH = 680;

/**
 * semantic-release puts the version in the first heading of the notes
 * (`## [1.2.3](compare-url) (2026-11-30)`). The dialog title already carries
 * the version, so that line would state it twice -- and drag a long compare
 * link along with it. Drop it only when it is that heading (one that mentions
 * this version); a note whose first heading says something else is left alone.
 */
const stripVersionHeading = (notes: string, version: string): string => {
    const leading = /^\s*#{1,2}\s+([^\r\n]*)(?:\r?\n)+/.exec(notes);
    if (!leading || !leading[1].includes(version)) {
        return notes;
    }
    return notes.slice(leading[0].length);
};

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
                <Footer>
                    <Button onClick={onDismiss}>{update.later}</Button>
                    <FooterActions>
                        <Button type="link" onClick={() => window.api.openExternal(RELEASE_PAGE)}>
                            {update.downloadFromGithub}
                        </Button>
                        {showDownload && (
                            <Button type="primary" onClick={onDownload}>
                                {update.download}
                            </Button>
                        )}
                    </FooterActions>
                </Footer>
            }
        >
            {notes ? (
                // Focusable so the keyboard can scroll a long note: the dialog
                // traps focus, and an unfocusable scroll area can only be
                // scrolled with the mouse.
                <ReleaseNotes
                    tabIndex={0}
                    role="region"
                    aria-label={update.releaseNotesTitle}
                    dangerouslySetInnerHTML={{ __html: formatMarkdown(notes) }}
                />
            ) : (
                <EmptyNotes>{update.noReleaseNotes}</EmptyNotes>
            )}
        </AppModal>
    );
};

const DialogTitle = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

const DialogSubtitle = styled.span`
    font-size: 12px;
    font-weight: 400;
    color: var(--pl-text-secondary);
`;

/**
 * Release notes typography.
 *
 * `formatMarkdown` is the card renderer: it emits plain `h2` / `ul` / `a`
 * markup with no styling of its own. Left to the browser, a changelog heading
 * is 24px with a 0.83em margin and a list indents 40px, which in a dialog
 * turns three entries into a page. Everything here pulls the document back to
 * body size and keeps long commit links inside the panel.
 */
const ReleaseNotes = styled.div`
    max-height: min(52vh, 460px);
    overflow: auto;
    padding-right: 4px;
    overflow-wrap: anywhere;
    line-height: 1.6;

    h1,
    h2 {
        margin: 16px 0 8px;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.4;
        color: var(--pl-text);
    }

    h3,
    h4,
    h5,
    h6 {
        margin: 14px 0 6px;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.4;
        color: var(--pl-text-secondary);
    }

    h1:first-child,
    h2:first-child,
    h3:first-child {
        margin-top: 0;
    }

    p {
        margin: 0 0 8px;
    }

    ul,
    ol {
        margin: 0 0 8px;
        padding-left: 18px;
        /* Keep the marker outside the text flow so a wrapped entry indents
           under its first line instead of starting at the panel edge. */
        list-style-position: outside;
    }

    li {
        margin: 0;
    }

    li + li {
        margin-top: 2px;
    }

    a {
        color: var(--pl-primary);
        text-decoration: none;
    }

    a:hover {
        text-decoration: underline;
    }

    img {
        max-width: 100%;
    }

    hr {
        margin: 12px 0;
        border: 0;
        border-top: 1px solid var(--pl-border);
    }

    > :last-child {
        margin-bottom: 0;
    }
`;

const EmptyNotes = styled.p`
    margin: 0;
    color: var(--pl-text-secondary);
`;

const Footer = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`;

const FooterActions = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;
