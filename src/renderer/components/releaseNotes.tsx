import * as React from 'react';
import styled from 'styled-components';
import formatMarkdown from './Kanban/Card/formatMarkdown';

/**
 * Both update dialogs are 680px wide: a semantic-release entry (a list item
 * plus its commit link) fits on one line instead of wrapping into three. The
 * global `.ant-modal { max-width: calc(100vw - 32px) }` caps narrow windows.
 */
export const UPDATE_DIALOG_WIDTH = 680;

/**
 * semantic-release puts the version in the first heading of the notes
 * (`## [1.2.3](compare-url) (2026-11-30)`). A dialog title already carries the
 * version, so that line would state it twice -- and drag a long compare link
 * along with it. Drop it only when it is that heading (one that mentions this
 * version); a note whose first heading says something else is left alone.
 */
export const stripVersionHeading = (notes: string, version: string): string => {
    const leading = /^\s*#{1,2}\s+([^\r\n]*)(?:\r?\n)+/.exec(notes);
    if (!leading || !leading[1].includes(version)) {
        return notes;
    }
    return notes.slice(leading[0].length);
};

/**
 * Release notes typography and the scrollable region around it.
 *
 * `formatMarkdown` is the card renderer: it emits plain `h2` / `ul` / `a`
 * markup with no styling of its own. Left to the browser, a changelog heading
 * is 24px with a 0.83em margin and a list indents 40px, which in a dialog
 * turns three entries into a page. Everything here pulls the document back to
 * body size and keeps long commit links inside the panel.
 *
 * The region is focusable on purpose: the dialog traps focus, and an
 * unfocusable scroll area can only be scrolled with the mouse.
 */
export const ReleaseNotes: React.FC<{ notes: string; label: string }> = ({ notes, label }) => (
    <NotesRegion
        tabIndex={0}
        role="region"
        aria-label={label}
        dangerouslySetInnerHTML={{ __html: formatMarkdown(notes) }}
    />
);

const NotesRegion = styled.div`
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

export const DialogTitle = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

export const DialogSubtitle = styled.span`
    font-size: 12px;
    font-weight: 400;
    color: var(--pl-text-secondary);
`;

export const DialogFooter = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
`;
