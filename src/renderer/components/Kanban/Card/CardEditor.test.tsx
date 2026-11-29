/**
 * Regression: closing the editor must not blank the card it is still showing.
 *
 * The dialog is force-rendered, so it stays on screen while the close motion
 * runs. The close action used to clear `editCard._id`, which made `card`
 * undefined in the first closing render: the "Created: ..." line (gated on
 * `card`) vanished while closing, the dialog shrank before it disappeared, and
 * `isCreating` flipped so a re-render during the close swapped in the create
 * layout. Closing now keeps `_id`/`listId`; only `isEditing` changes.
 */
import * as React from 'react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { rootReducer } from '../../../reducers';
import { POPUP_CONTAINER_ID } from '../../popupLayer';
import { feedback } from '../../feedback';
import { actions } from '../action';
import { CardInDetail } from './CardEditor';

jest.mock('../../feedback', () => ({
    ...jest.requireActual('../../feedback'),
    feedback: { confirm: jest.fn(), toast: jest.fn() },
}));

const CARD = {
    _id: 'card-1',
    title: 'T',
    content: 'C',
    createdTime: 1600000000000,
    sessionIds: [],
    spentTimeInHour: { estimated: 1, actual: 0 },
};

const preloadedState = {
    kanban: {
        boards: {
            'board-1': {
                _id: 'board-1',
                lists: ['list-1'],
                doneList: 'done-list',
            },
        },
        lists: {
            'list-1': { _id: 'list-1', cards: ['card-1'] },
        },
        cards: { 'card-1': CARD },
        kanban: {
            isSearching: false,
            sortedBy: 'recent',
            sortDirection: 'asc',
            editCard: { isEditing: false, listId: '' },
        },
    },
};

describe('CardEditor close', () => {
    let store: any;

    beforeEach(() => {
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);

        // The auto-sizing textarea reports NaN heights in jsdom; antd logs it.
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        store = createStore(rootReducer, preloadedState as any, applyMiddleware(thunk));

        render(
            <Provider store={store}>
                <CardInDetail />
            </Provider>
        );
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        (console.error as jest.Mock).mockRestore();
        (console.warn as jest.Mock).mockRestore();
    });

    it('keeps the card rendered while the dialog closes', async () => {
        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', 'card-1') as any);
        });
        await waitFor(() => expect(screen.getByText(/Created:/)).toBeTruthy());

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        });

        // Closed, but the id is still there for the closing frames...
        expect(store.getState().kanban.kanban.editCard).toEqual({
            isEditing: false,
            _id: 'card-1',
            listId: 'list-1',
        });
        // ...so the still-mounted dialog keeps showing the edited card instead
        // of collapsing into the create layout.
        expect(screen.getByText(/Created:/)).toBeTruthy();
        expect(screen.getByText(/Actual Spent Time/)).toBeTruthy();
        expect(screen.queryByText(/Create a new card/)).toBeNull();
    });
    it('leaves the focus off the element that opened the editor', async () => {
        // Regression: rc-dialog's `focusTriggerAfterClose` hands the focus
        // back once the dialog closes. That element then matches
        // `:focus-visible` (the close came from Ctrl+Enter) and paints its
        // focus ring -- a 3px blue outline. On the Tabs content (the click on
        // a card focuses that full-window box) it showed up as a blue band
        // under the title bar; on the add-card / board-settings buttons it
        // looked like a stuck hover state.
        const trigger = document.createElement('button');
        document.body.appendChild(trigger);
        trigger.focus();
        expect(document.activeElement).toBe(trigger);

        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', 'card-1') as any);
        });
        const title = await screen.findByLabelText('Title');
        (title as HTMLInputElement).focus();
        expect(document.activeElement).toBe(title);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        });

        expect({ focusReturnedToTheTrigger: document.activeElement === trigger }).toEqual({
            focusReturnedToTheTrigger: false,
        });
    });
});

describe('CardEditor focus', () => {
    let store: any;

    beforeEach(() => {
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);

        // The auto-sizing textarea reports NaN heights in jsdom; antd logs it.
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        store = createStore(rootReducer, preloadedState as any, applyMiddleware(thunk));

        render(
            <Provider store={store}>
                <CardInDetail />
            </Provider>
        );
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        (console.error as jest.Mock).mockRestore();
        (console.warn as jest.Mock).mockRestore();
    });

    // Regression: the dialog is force-rendered, so no field remounts when it
    // opens and React's `autoFocus` never fires. The focus used to stay on
    // the dialog container, and the first keystrokes of a new card went
    // nowhere.
    it('starts a new card in the title field', async () => {
        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', undefined) as any);
        });

        const title = await screen.findByLabelText('Title');
        await waitFor(() => expect(document.activeElement).toBe(title));
    });

    // Regression: same force-render path as above. Editing is for the body:
    // the title already exists, the description is what the card was opened
    // for.
    it('starts an existing card in the description field', async () => {
        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', 'card-1') as any);
        });

        const description = await screen.findByRole('textbox', { name: 'Description' });
        await waitFor(() => expect(document.activeElement).toBe(description));
    });
});

describe('CardEditor delete', () => {
    let store: any;

    beforeEach(() => {
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);

        // The auto-sizing textarea reports NaN heights in jsdom; antd logs it.
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        store = createStore(rootReducer, preloadedState as any, applyMiddleware(thunk));

        render(
            <Provider store={store}>
                <CardInDetail />
            </Provider>
        );
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        (console.error as jest.Mock).mockRestore();
        (console.warn as jest.Mock).mockRestore();
        jest.restoreAllMocks();
        jest.clearAllMocks();
    });

    it('names the card in a modal confirm and deletes only after it is accepted', async () => {
        // The cascade runs in the main process; this test is about the dialog,
        // so stub the command with the result it would return for this card.
        jest.spyOn((window as any).api, 'deleteKanbanItems').mockResolvedValue({
            cards: ['card-1'],
            lists: [],
            boards: [],
            updatedLists: {},
            updatedBoards: {},
        });
        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', 'card-1') as any);
        });

        const deleteButton = await screen.findByRole('button', { name: /Delete/ });

        await act(async () => {
            fireEvent.click(deleteButton);
        });

        expect(feedback.confirm).toHaveBeenCalledTimes(1);
        expect(feedback.confirm).toHaveBeenCalledWith(
            expect.objectContaining({ title: expect.stringContaining(CARD.title) })
        );
        expect(store.getState().kanban.cards['card-1']).toBeDefined();

        const { onOk } = (feedback.confirm as jest.Mock).mock.calls[0][0];
        await act(async () => {
            await onOk();
        });
        expect(store.getState().kanban.cards['card-1']).toBeUndefined();
    });
});
