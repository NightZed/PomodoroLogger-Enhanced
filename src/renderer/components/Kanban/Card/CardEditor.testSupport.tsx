/**
 * Shared harness for the card-editor tests: the store, the popup container and
 * the console spies were copy-pasted into every describe, and the estimate
 * tests needed the same setup. The card can be overridden where the tests care
 * about a particular stored value.
 */
import * as React from 'react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { act, cleanup, render } from '@testing-library/react';

import { rootReducer } from '../../../reducers';
import { POPUP_CONTAINER_ID } from '../../popupLayer';
import { actions } from '../action';
import { CardInDetail } from './CardEditor';

export const CARD = {
    _id: 'card-1',
    title: 'T',
    content: 'C',
    createdTime: 1600000000000,
    sessionIds: [],
    spentTimeInHour: { estimated: 1, actual: 0 },
};

const makeState = (card: any, open: boolean) => ({
    kanban: {
        boards: {
            'board-1': {
                _id: 'board-1',
                lists: ['list-1'],
                doneList: 'done-list',
            },
        },
        lists: { 'list-1': { _id: 'list-1', cards: [card._id] } },
        cards: { [card._id]: card },
        kanban: {
            isSearching: false,
            sortedBy: 'recent',
            sortDirection: 'asc',
            editCard: open
                ? { isEditing: true, listId: 'list-1', _id: card._id }
                : { isEditing: false, listId: '' },
        },
    },
});

const renderEditor = (card: any, open: boolean) => {
    const popupLayer = document.createElement('div');
    popupLayer.id = POPUP_CONTAINER_ID;
    document.body.appendChild(popupLayer);

    // The auto-sizing textarea reports NaN heights in jsdom; antd logs it.
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const store = createStore(rootReducer, makeState(card, open) as any, applyMiddleware(thunk));

    const view = render(
        <Provider store={store}>
            <CardInDetail />
        </Provider>
    );

    return { ...view, store };
};

export const renderCardEditor = (card: any = CARD) => renderEditor(card, false);

/** Renders the editor already open, skipping the extra open dispatch render. */
export const renderOpenCardEditor = (card: any = CARD) => renderEditor(card, true);

/** Opens the editor the way a card click does; `cardId` undefined creates. */
export const openCardEditor = async (store: any, cardId?: string) => {
    await act(async () => {
        store.dispatch(actions.setEditCard(true, 'list-1', cardId) as any);
    });
};

/** Closes the editor like its Cancel / X does, keeping the ids for a reopen. */
export const closeCardEditor = async (store: any, cardId?: string) => {
    await act(async () => {
        store.dispatch(actions.setEditCard(false, 'list-1', cardId) as any);
    });
};

export const cleanupCardEditor = () => {
    cleanup();
    document.body.innerHTML = '';
    (console.error as jest.Mock).mockRestore();
    (console.warn as jest.Mock).mockRestore();
};
