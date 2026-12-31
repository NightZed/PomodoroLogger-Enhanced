import { createAction, createReducer } from '@reduxjs/toolkit';
import { Dispatch } from 'redux';
import { applyKanbanDeletion, deleteKanbanItems } from '../deletion';
import { applySessionEditsResult } from '../sessionEdits';
import { applyFinishedSession } from '../finishedSession';
import { applyCardMove } from '../cardMove';
import { applyDataRepair } from '../dataRepair';
import { applyKanbanSnapshot } from '../snapshot';
import { actions as listActions } from '../List/action';
import { workers } from '../../../workers';
import { Card, CardLabel, CardMark } from '../type';
import { normalizeCardMark } from '../cardMark';

const db = workers.dbWorkers.cardsDB;

export type CardsState = { [_id: string]: Card };

const addCard = createAction(
    '[Card]ADD',
    (_id: string, title?: string, content?: string, createdTime?: number, mark?: CardMark) => ({
        payload: { _id, title, content, createdTime, ...normalizeCardMark(mark ?? {}) },
    })
);

const renameCard = createAction('[Card]RENAME', (_id: string, title: string) => ({
    payload: { _id, title },
}));

const setContent = createAction('[Card]SET_CONTENT', (_id: string, content: string) => ({
    payload: { _id, content },
}));

const setEstimatedTime = createAction(
    '[Card]SET_ESTIMATED_TIME',
    (_id: string, estimatedTime: number) => ({ payload: { _id, estimatedTime } })
);

const setLabels = createAction('[Card]SET_LABELS', (_id: string, labels: CardLabel[]) => ({
    payload: { _id, labels },
}));

const setCardMark = createAction('[Card]SET_MARK', (_id: string, mark: CardMark) => ({
    payload: { _id, mark },
}));

const addActualTime = createAction('[Card]ADD_ACTUAL_TIME', (_id: string, plus: number) => ({
    payload: { _id, plus },
}));

const setCompletedTime = createAction(
    '[Card]SET_COMPLETED_TIME',
    (_id: string, completedTime?: number) => ({ payload: { _id, completedTime } })
);

const deleteCard = createAction('[Card]DELETE_CARD', (_id: string) => ({ payload: { _id } }));

const setCards = createAction('[Card]SET_CARDS', (cards: CardsState) => ({ payload: cards }));

export const actions = {
    fetchCards: () => async (dispatch: Dispatch) => {
        const cards: Card[] = await db.find({}, {});
        const cardMap: CardsState = {};
        for (const card of cards) {
            cardMap[card._id] = card;
        }

        dispatch(setCards(cardMap));
    },
    renameCard: (_id: string, title: string) => async (dispatch: Dispatch) => {
        dispatch(renameCard(_id, title));
        await db.update({ _id }, { $set: { title } });
    },
    setContent: (_id: string, content: string) => async (dispatch: Dispatch) => {
        dispatch(setContent(_id, content));
        await db.update({ _id }, { $set: { content } });
    },
    setEstimatedTime: (_id: string, estimatedTime: number) => async (dispatch: Dispatch) => {
        dispatch(setEstimatedTime(_id, estimatedTime));
        await db.update({ _id }, { $set: { 'spentTimeInHour.estimated': estimatedTime } });
    },
    setLabels: (_id: string, labels: CardLabel[]) => async (dispatch: Dispatch) => {
        dispatch(setLabels(_id, labels));
        await db.update({ _id }, { $set: { labels } });
    },
    setCardMark: (_id: string, mark: CardMark) => async (dispatch: Dispatch) => {
        const normalized = normalizeCardMark(mark);
        dispatch(setCardMark(_id, normalized));
        const $set: { [key: string]: string } = {};
        const $unset: { [key: string]: boolean } = {};
        for (const key of ['icon', 'color', 'colorStyle'] as const) {
            const value = normalized[key];
            if (value === undefined) {
                $unset[key] = true;
            } else {
                $set[key] = value;
            }
        }
        const update: {
            $set?: { [key: string]: string };
            $unset?: { [key: string]: boolean };
        } = {};
        if (Object.keys($set).length > 0) {
            update.$set = $set;
        }
        if (Object.keys($unset).length > 0) {
            update.$unset = $unset;
        }
        if (Object.keys(update).length > 0) {
            await db.update({ _id }, update);
        }
    },
    // Called when a card is moved into the done list of its board, or when the
    // completion time is edited in the card editor. The value is kept when the
    // card leaves the done list again, so it can be shown as the last
    // completion time instead; passing `undefined` clears the stamp.
    setCompletedTime: (_id: string, completedTime?: number) => async (dispatch: Dispatch) => {
        dispatch(setCompletedTime(_id, completedTime));
        if (completedTime === undefined) {
            await db.update({ _id }, { $unset: { completedTime: true } });
            return;
        }

        await db.update({ _id }, { $set: { completedTime } });
    },
    addActualTime: (_id: string, plus: number) => async (dispatch: Dispatch) => {
        dispatch(addActualTime(_id, plus));
        await db.update({ _id }, { $inc: { 'spentTimeInHour.actual': plus } });
    },
    deleteCard: (_id: string, _listId: string) => async (dispatch: Dispatch) => {
        await deleteKanbanItems({ cards: [_id] })(dispatch);
    },
    addCard:
        (_id: string, listId: string, title: string, content: string = '', mark?: CardMark) =>
        async (dispatch: Dispatch) => {
            const now = +new Date();
            const normalized = normalizeCardMark(mark ?? {});
            dispatch(addCard(_id, title, content, now, normalized));
            await listActions.addCardById(listId, _id)(dispatch);
            await db.insert({
                _id,
                title,
                content,
                sessionIds: [],
                spentTimeInHour: {
                    estimated: 0,
                    actual: 0,
                },
                createdTime: now,
                ...normalized,
            } as Card);
        },
};

export const cardReducer = createReducer<CardsState>({}, (builder) => {
    builder
        .addCase(
            addCard,
            (
                state,
                { payload: { _id, title = '', content = '', createdTime = +new Date(), ...mark } }
            ) => {
                return {
                    ...state,
                    [_id]: {
                        _id,
                        title,
                        content,
                        createdTime,
                        sessionIds: [],
                        spentTimeInHour: {
                            actual: 0,
                            estimated: 0,
                        },
                        ...mark,
                    },
                };
            }
        )
        .addCase(renameCard, (state, { payload: { _id, title } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    title,
                },
            };
        })
        .addCase(setContent, (state, { payload: { _id, content } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    content,
                },
            };
        })
        .addCase(setEstimatedTime, (state, { payload: { _id, estimatedTime } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    spentTimeInHour: {
                        actual: state[_id].spentTimeInHour.actual,
                        estimated: estimatedTime,
                    },
                },
            };
        })
        .addCase(setLabels, (state, { payload: { _id, labels } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    labels,
                },
            };
        })
        .addCase(setCardMark, (state, { payload: { _id, mark } }) => {
            const card = { ...state[_id] };
            delete card.icon;
            delete card.color;
            delete card.colorStyle;
            if (mark.icon !== undefined) {
                card.icon = mark.icon;
            }
            if (mark.color !== undefined) {
                card.color = mark.color;
            }
            if (mark.colorStyle !== undefined) {
                card.colorStyle = mark.colorStyle;
            }
            return {
                ...state,
                [_id]: card,
            };
        })
        .addCase(setCompletedTime, (state, { payload: { _id, completedTime } }) => {
            const card = { ...state[_id] };
            if (completedTime === undefined) {
                // drop the key entirely so `completedTime` stays absent, not undefined
                delete card.completedTime;
            } else {
                card.completedTime = completedTime;
            }

            return {
                ...state,
                [_id]: card,
            };
        })
        .addCase(deleteCard, (state, { payload: { _id } }) => {
            const { [_id]: _deleted, ...rest } = state;
            return rest;
        })
        .addCase(applyKanbanDeletion, (state, { payload }) => {
            if (payload.cards.length === 0) {
                return state;
            }
            const next = { ...state };
            for (const _id of payload.cards) {
                delete next[_id];
            }
            return next;
        })
        .addCase(setCards, (state, { payload }) => payload)
        .addCase(applyKanbanSnapshot, (_state, { payload }) => payload.cards)
        .addCase(applySessionEditsResult, (state, { payload }) => {
            const updated = payload.updatedCards;
            if (Object.keys(updated).length === 0) {
                return state;
            }
            return { ...state, ...updated };
        })
        .addCase(applyCardMove, (state, { payload }) => {
            const updated = payload.updatedCards;
            if (Object.keys(updated).length === 0) {
                return state;
            }
            return { ...state, ...updated };
        })
        .addCase(applyDataRepair, (state, { payload }) => {
            if (
                payload.removedCards.length === 0 &&
                Object.keys(payload.updatedCards).length === 0
            ) {
                return state;
            }
            const next = { ...state };
            for (const _id of payload.removedCards) {
                delete next[_id];
            }
            for (const [id, card] of Object.entries(payload.updatedCards)) {
                next[id] = card;
            }
            return next;
        })
        .addCase(addActualTime, (state, { payload: { _id, plus } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    spentTimeInHour: {
                        ...state[_id].spentTimeInHour,
                        actual: state[_id].spentTimeInHour.actual + plus,
                    },
                },
            };
        })
        .addCase(applyFinishedSession, (state, { payload }) => {
            if (payload.card === undefined) {
                return state;
            }
            return { ...state, [payload.card._id]: payload.card };
        });
});

export type CardActionTypes = { [key in keyof typeof actions]: (typeof actions)[key] };
