import * as React from 'react';
import { App as AntdApp } from 'antd';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { render, screen, within } from '@testing-library/react';
import { FeedbackContextBridge } from '../feedback/Feedback';

export interface SessionContextState {
    boards: { [id: string]: any };
    /** Lists and cards behind the card picker; empty is fine when unused. */
    lists?: { [id: string]: any };
    cards?: { [id: string]: any };
}

/**
 * The slices the project and card pickers read through `connect`.
 *
 * The session dialogs take `boards` / `cards` as props (so they stay
 * presentational), while the pickers they open are connected components and
 * would throw without a store. Keep passing the same fixtures to both.
 */
const makeStore = (state: SessionContextState) =>
    createStore((value: unknown) => value, { kanban: { lists: {}, cards: {}, ...state } } as any);

/**
 * Renders a session dialog the way the app does: antd's App and the feedback
 * bridge (confirm/toast/notice are real), plus a store for the pickers.
 *
 * `rerender` keeps the same wrapper and store, so a test can hand the dialog
 * new props without rebuilding the providers.
 */
export const renderSessionDialog = (ui: React.ReactElement, state: SessionContextState) => {
    const store = makeStore(state);
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
        <AntdApp>
            <FeedbackContextBridge />
            <Provider store={store}>{children}</Provider>
        </AntdApp>
    );

    return render(ui, { wrapper: Wrapper });
};

/**
 * The open dialog whose title is `title`.
 *
 * A dialog opened from another one cannot be found by role and name: in tests
 * every antd modal reuses the same generated title id, so both dialogs resolve
 * their accessible name from the first title in the document. The title text
 * and the dialog role are still what a user relies on, so this queries those.
 */
export const dialogTitled = (title: string | RegExp): HTMLElement => {
    // Open dialogs only: a picker without `destroyOnHidden` keeps its title in
    // the DOM after closing, and a role query skips what is not visible.
    const dialog = screen
        .getAllByRole('dialog')
        .find((candidate) => within(candidate).queryAllByText(title).length > 0);
    if (dialog === undefined) {
        throw new Error(`No dialog titled ${String(title)}`);
    }
    return dialog as HTMLElement;
};
