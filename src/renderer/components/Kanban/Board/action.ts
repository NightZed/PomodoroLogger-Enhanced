import { createAction, createReducer } from '@reduxjs/toolkit';
import { Dispatch } from 'redux';
import { actions as listActions } from '../List/action';
import { applyKanbanDeletion, deleteKanbanItems } from '../deletion';
import { applySessionEditsResult } from '../sessionEdits';
import { applyFinishedSession } from '../finishedSession';
import { applyCardMove } from '../cardMove';
import { applyDataRepair } from '../dataRepair';
import { applyKanbanSnapshot } from '../snapshot';
import type { KanbanSnapshot } from '../snapshot';
import { actions as cardActions } from '../Card/action';
import { actions as kanbanActions } from '../action';
import { uid } from '../../../../utils/uid';
import { t } from '../../../i18n';
import { actions as timerActions, DistractingRow } from '../../Timer/action';
import { RootState } from '../../../reducers';
import { workers } from '../../../workers';
import { PomodoroRecord } from '../../../monitor/type';
import { AggInfo, BoardColorStyle, Card, CardView, KanbanBoard, List, MoveInfo } from '../type';
import { getBoardIconOption, normalizeBoardColor, normalizeBoardColorStyle } from '../boardMarks';
import { normalizeCardMark, withCardMark } from '../cardMark';
import type { ListsState } from '../type';
import type { CardsState } from '../Card/action';

const db = workers.dbWorkers.kanbanDB;
const listsDB = workers.dbWorkers.listsDB;
const cardsDB = workers.dbWorkers.cardsDB;
const sessionDB = workers.dbWorkers.sessionDB;
const moveDB = workers.dbWorkers.moveDB;

export const defaultBoard: KanbanBoard = {
    _id: '',
    lists: [],
    name: '',
    focusedList: '',
    doneList: '',
    description: '',
    cardView: 'full',
    relatedSessions: [],
    spentHours: 0,
    createdTime: 0,
};

export type KanbanBoardState = { [_id: string]: KanbanBoard };

/** The optional identifier fields of a board, as drafted in the editor. */
export interface BoardMarksFields {
    icon?: string;
    color?: string;
    colorStyle?: BoardColorStyle;
}

/**
 * Keeps only the values a board should store: unknown icons, malformed
 * colours and unknown styles are dropped instead of being persisted.
 */
const normalizeBoardMarks = (marks: BoardMarksFields | undefined): BoardMarksFields => {
    const result: BoardMarksFields = {};
    if (marks === undefined) {
        return result;
    }
    const icon = getBoardIconOption(marks.icon)?.key;
    if (icon !== undefined) {
        result.icon = icon;
    }
    const color = normalizeBoardColor(marks.color);
    if (color !== undefined) {
        result.color = color;
    }
    const colorStyle = normalizeBoardColorStyle(marks.colorStyle);
    if (colorStyle !== undefined) {
        result.colorStyle = colorStyle;
    }
    return result;
};

/**
 * Boards stored before `cardView` existed (and boards created by an older
 * backup import) have no value; `full` is the default view. `collapsed` is
 * deliberately not consulted any more -- the field was replaced outright.
 */
export const getCardView = (board?: Pick<KanbanBoard, 'cardView'>): CardView =>
    board?.cardView ?? 'full';

const addBoard = createAction(
    '[Board]ADD',
    (
        _id: string,
        name: string,
        description: string,
        lists: string[],
        focusedList: string,
        doneList: string,
        createdTime: number,
        marks?: BoardMarksFields
    ) => ({
        payload: { _id, name, description, lists, focusedList, doneList, createdTime, marks },
    })
);

const moveList = createAction(
    '[Board]MOVE_LIST',
    (_id: string, fromIndex: number, toIndex: number) => ({ payload: { _id, fromIndex, toIndex } })
);

const renameBoard = createAction('[Board]RENAME', (_id, name) => ({ payload: { _id, name } }));

const addList = createAction('[Board]ADD_LIST', (_id, listId) => ({
    payload: { _id, cardId: listId },
}));

const deleteBoard = createAction('[Board]DEL_BOARD', (_id) => ({ payload: { _id } }));

const deleteList = createAction('[Board]DEL_LIST', (_id, listId) => ({ payload: { _id, listId } }));

const setLastVisitTime = createAction('[Board]SET_LAST_VISIT_TIME', (_id, time) => ({
    payload: { _id, time },
}));

const editBoard = createAction(
    '[Board]EDIT',
    (
        _id: string,
        name: string,
        description: string,
        hidden: boolean,
        marks?: BoardMarksFields
    ) => ({
        payload: { _id, name, description, hidden, marks },
    })
);

const setPin = createAction('[Board]SET_PIN', (_id: string, pin: boolean) => ({
    payload: { _id, pin },
}));

const _updateAggInfo = createAction('[Board]UPDATE_AGG_INFO', (_id: string, aggInfo: AggInfo) => ({
    payload: { _id, aggInfo },
}));

const setDistractionList = createAction(
    '[Board]SET_DISTRACTION_LIST',
    (_id: string, distractionList?: DistractingRow[]) => ({ payload: { _id, distractionList } })
);

const setCardView = createAction('[Board]SET_CARD_VIEW', (_id: string, cardView: CardView) => ({
    payload: { _id, cardView },
}));

export const boardReducer = createReducer<KanbanBoardState>({}, (builder) => {
    builder
        .addCase(
            addBoard,
            (
                state,
                {
                    payload: {
                        _id,
                        name,
                        description,
                        lists,
                        focusedList,
                        doneList,
                        createdTime,
                        marks,
                    },
                }
            ) => ({
                ...state,
                [_id]: {
                    ...defaultBoard,
                    _id,
                    description,
                    name,
                    lists,
                    focusedList,
                    doneList,
                    createdTime,
                    ...marks,
                },
            })
        )
        .addCase(applyKanbanSnapshot, (_state, { payload }) => payload.boards)
        .addCase(setPin, (state, { payload: { _id, pin } }) => ({
            ...state,
            [_id]: {
                ...state[_id],
                pin,
            },
        }))
        .addCase(moveList, (state, { payload: { _id, fromIndex, toIndex } }) => {
            const lists = state[_id].lists.concat();
            const [rm] = lists.splice(fromIndex, 1);
            lists.splice(toIndex, 0, rm);
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    lists,
                },
            };
        })
        .addCase(renameBoard, (state, { payload: { _id, name } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    name,
                },
            };
        })
        .addCase(addList, (state, { payload: { _id, cardId } }) => ({
            ...state,
            [_id]: {
                ...state[_id],
                lists: [...state[_id].lists, cardId],
            },
        }))
        .addCase(deleteBoard, (state, { payload: { _id } }) => {
            const { [_id]: _del, ...rest } = state;
            return rest;
        })
        .addCase(applyKanbanDeletion, (state, { payload }) => {
            const next = { ...state };
            for (const _id of payload.boards) {
                delete next[_id];
            }
            for (const [id, board] of Object.entries(payload.updatedBoards)) {
                next[id] = board;
            }
            return next;
        })
        .addCase(applySessionEditsResult, (state, { payload }) => {
            const updated = payload.updatedBoards;
            if (Object.keys(updated).length === 0) {
                return state;
            }
            return { ...state, ...updated };
        })
        .addCase(applyCardMove, (state, { payload }) => {
            const updated = payload.updatedBoards;
            if (Object.keys(updated).length === 0) {
                return state;
            }
            return { ...state, ...updated };
        })
        .addCase(applyDataRepair, (state, { payload }) => {
            const updated = payload.updatedBoards;
            if (Object.keys(updated).length === 0) {
                return state;
            }
            return { ...state, ...updated };
        })
        .addCase(deleteList, (state, { payload: { _id, listId } }) => ({
            ...state,
            [_id]: {
                ...state[_id],
                lists: state[_id].lists.filter((v) => v !== listId),
            },
        }))
        .addCase(applyFinishedSession, (state, { payload }) => {
            if (payload.board === undefined) {
                return state;
            }
            return { ...state, [payload.board._id]: payload.board };
        })
        .addCase(setLastVisitTime, (state, { payload: { _id, time } }) => {
            return {
                ...state,
                [_id]: {
                    ...state[_id],
                    lastVisitTime: time,
                },
            };
        })
        .addCase(editBoard, (state, { payload: { _id, name, description, hidden, marks } }) => {
            const next: KanbanBoard = {
                ...state[_id],
                name,
                description,
                hidden,
            };
            if (marks !== undefined) {
                if (marks.icon !== undefined) {
                    next.icon = marks.icon;
                } else {
                    delete next.icon;
                }
                if (marks.color !== undefined) {
                    next.color = marks.color;
                } else {
                    delete next.color;
                }
                if (marks.colorStyle !== undefined) {
                    next.colorStyle = marks.colorStyle;
                } else {
                    delete next.colorStyle;
                }
            }
            return {
                ...state,
                [_id]: next,
            };
        })
        .addCase(setDistractionList, (state, { payload: { _id, distractionList } }) => ({
            ...state,
            [_id]: {
                ...state[_id],
                distractionList,
            },
        }))
        .addCase(setCardView, (state, { payload: { _id, cardView } }) => ({
            ...state,
            [_id]: {
                ...state[_id],
                cardView,
            },
        }));
});

/**
 * Backfill createdTime for legacy boards (created before the field existed):
 * 1. use the earliest createdTime among the board's cards (a card must be created
 *    after its board, so this is a lower bound of the board's creation time);
 * 2. fall back to the earliest startTime of the board's related sessions;
 * 3. keep the field missing when no signal is available.
 * The estimation is persisted once, so following runs skip the backfill.
 */
async function backfillCreatedTimes(boardMap: KanbanBoardState) {
    const legacyBoardIds = Object.keys(boardMap).filter(
        (boardId) => !boardMap[boardId].createdTime
    );
    // nothing to migrate, skip querying the other collections
    if (legacyBoardIds.length === 0) {
        return;
    }

    const lists: List[] = await listsDB.find({}, {});
    const listMap: { [_id: string]: List } = {};
    for (const list of lists) {
        listMap[list._id] = list;
    }

    const cards: Card[] = await cardsDB.find({}, {});
    const cardCreatedTime: { [_id: string]: number } = {};
    for (const card of cards) {
        if (typeof card.createdTime === 'number') {
            cardCreatedTime[card._id] = card.createdTime;
        }
    }

    const noCardSignal: string[] = [];
    for (const boardId of legacyBoardIds) {
        const board = boardMap[boardId];
        let createdTime: number | undefined;
        for (const listId of board.lists) {
            const list = listMap[listId];
            if (list == null) {
                continue;
            }

            for (const cardId of list.cards) {
                const time = cardCreatedTime[cardId];
                if (time != null && (createdTime === undefined || time < createdTime)) {
                    createdTime = time;
                }
            }
        }

        if (createdTime === undefined) {
            noCardSignal.push(boardId);
        } else {
            boardMap[boardId].createdTime = createdTime;
            await db.update({ _id: boardId }, { $set: { createdTime } });
        }
    }

    if (noCardSignal.length === 0) {
        return;
    }

    const records: PomodoroRecord[] = await sessionDB.find({ boardId: { $in: noCardSignal } }, {});
    const earliestStartTime: { [boardId: string]: number } = {};
    for (const record of records) {
        if (record.boardId == null) {
            continue;
        }

        const known = earliestStartTime[record.boardId];
        if (known === undefined || record.startTime < known) {
            earliestStartTime[record.boardId] = record.startTime;
        }
    }

    for (const boardId of noCardSignal) {
        const createdTime = earliestStartTime[boardId];
        if (createdTime != null) {
            boardMap[boardId].createdTime = createdTime;
            await db.update({ _id: boardId }, { $set: { createdTime } });
        }
    }
}

/**
 * Backfill completedTime for legacy cards (completed before the field
 * existed):
 * 1. for cards that were moved into a board's done list, use the latest such
 *    move recorded in moveDB;
 * 2. fall back to createdTime for cards that were created directly inside a
 *    done list and never moved into it;
 * 3. keep the field missing when no signal is available.
 * Cards already carrying a completedTime (auto stamps and manual values) are
 * left untouched, so every card is backfilled at most once.
 */
async function backfillCompletedTimes(boardMap: KanbanBoardState) {
    const doneListIds = Object.values(boardMap)
        .map((board) => board.doneList)
        .filter((listId) => listId !== '');
    if (doneListIds.length === 0) {
        return;
    }

    const cards: Card[] = await cardsDB.find({}, {});
    const cardById: { [_id: string]: Card } = {};
    const unstampedCardIds: string[] = [];
    for (const card of cards) {
        cardById[card._id] = card;
        if (card.completedTime === undefined) {
            unstampedCardIds.push(card._id);
        }
    }

    if (unstampedCardIds.length === 0) {
        return;
    }

    const completedTimeByCard: { [cardId: string]: number } = {};
    const moves: MoveInfo[] = await moveDB.find(
        { toListId: { $in: doneListIds }, cardId: { $in: unstampedCardIds } },
        {}
    );
    for (const move of moves) {
        const known = completedTimeByCard[move.cardId];
        if (known === undefined || move.time > known) {
            completedTimeByCard[move.cardId] = move.time;
        }
    }

    // Cards created directly inside a done list were never moved into it:
    // fall back to their creation time.
    const doneLists: List[] = await listsDB.find({ _id: { $in: doneListIds } }, {});
    for (const list of doneLists) {
        for (const cardId of list.cards) {
            if (completedTimeByCard[cardId] !== undefined) {
                continue;
            }

            const createdTime = cardById[cardId]?.createdTime;
            if (typeof createdTime === 'number') {
                completedTimeByCard[cardId] = createdTime;
            }
        }
    }

    for (const cardId of unstampedCardIds) {
        const completedTime = completedTimeByCard[cardId];
        if (completedTime === undefined) {
            continue;
        }

        await cardsDB.update({ _id: cardId }, { $set: { completedTime } });
    }
}

/**
 * Drop the retired `collapsed` display flag from stored boards. It was
 * replaced by `cardView`; keeping both would leave two competing view-state
 * fields in `doc`. The physical SQLite column stays (the schema only ever adds
 * columns), but it is no longer part of `boardSpec`, so it is never read or
 * written. Runs at most one real cleanup per database: after the first pass
 * the query matches nothing.
 */
async function removeLegacyCollapsedFlag() {
    const legacy = await db.find({ collapsed: { $exists: true } }, {});
    for (const board of legacy) {
        await db.update({ _id: board._id }, { $unset: { collapsed: true } });
    }
}

/**
 * Reads boards, lists and cards in one go.
 *
 * Every consumer that replaces the tree (first paint, import, delete all) has
 * to replace all three together: they reference each other by id, and a store
 * where only one of them is new has rows pointing at nothing.
 */
export const readKanbanSnapshot = async (): Promise<KanbanSnapshot> => {
    await removeLegacyCollapsedFlag();
    const boards: KanbanBoard[] = await db.find({}, {});
    const boardMap: KanbanBoardState = {};
    for (const board of boards) {
        boardMap[board._id] = board;
    }

    await backfillCreatedTimes(boardMap);
    await backfillCompletedTimes(boardMap);

    const lists: List[] = await listsDB.find({}, {});
    const listMap: ListsState = {};
    for (const list of lists) {
        listMap[list._id] = list;
    }

    const cards: Card[] = await cardsDB.find({}, {});
    const cardMap: CardsState = {};
    for (const card of cards) {
        cardMap[card._id] = withCardMark(card, normalizeCardMark(card));
    }

    return { boards: boardMap, lists: listMap, cards: cardMap };
};

export const actions = {
    fetchBoards: () => async (dispatch: Dispatch) => {
        const snapshot = await readKanbanSnapshot();
        dispatch(applyKanbanSnapshot(snapshot));
        await kanbanActions.fetchSortState()(dispatch);
    },
    moveList: (_id: string, fromIndex: number, toIndex: number) => async (dispatch: Dispatch) => {
        dispatch(moveList(_id, fromIndex, toIndex));
        const board: KanbanBoard = await db.findOne({ _id });
        const lists = board.lists;
        const [del] = lists.splice(fromIndex, 1);
        lists.splice(toIndex, 0, del);
        await db.update({ _id }, { $set: { lists } });
    },
    renameBoard: (_id: string, name: string) => async (dispatch: Dispatch) => {
        dispatch(renameBoard(_id, name));
        await db.update({ _id }, { $set: { name } });
    },
    addList: (_id: string, listTitle: string) => async (dispatch: Dispatch) => {
        const listId = uid();
        dispatch(addList(_id, listId));
        await listActions.addList(listId, listTitle)(dispatch);
        await db.update({ _id }, { $push: { lists: listId } });
    },
    addListById: (_id: string, listId: string) => async (dispatch: Dispatch) => {
        dispatch(addList(_id, listId));
        await db.update({ _id }, { $push: { lists: listId } });
    },
    deleteBoard: (_id: string) => async (dispatch: Dispatch, getState?: () => RootState) => {
        // `timer.boardId` (the focusing board on the Timer page) may
        // point at the board being deleted. Leaving it dangling makes the
        // Timer's sider keep rendering the lists/cards of a nonexistent
        // board, which crashes the renderer as soon as the board state is
        // removed. Clear the selection in the same update batch.
        if (getState !== undefined && getState().timer.boardId === _id) {
            dispatch(timerActions.setBoardId(undefined));
        }
        await kanbanActions.setChosenBoardId(undefined)(dispatch);
        await deleteKanbanItems({ boards: [_id] })(dispatch);
    },
    deleteList: (_boardId: string, listId: string) => async (dispatch: Dispatch) => {
        await deleteKanbanItems({ lists: [listId] })(dispatch);
    },

    addBoard:
        (_id: string, name: string, description: string = '', marks?: BoardMarksFields) =>
        async (dispatch: Dispatch) => {
            const createdTime = new Date().getTime();
            const normalizedMarks = normalizeBoardMarks(marks);
            const lists = [];
            // Written into the database in the language active at creation
            // time: an existing board keeps its names across a language switch.
            const listNames = [
                t('kanban.defaultList.backlog'),
                t('kanban.defaultList.todo'),
                t('kanban.defaultList.inProgress'),
                t('kanban.defaultList.done'),
            ];
            for (const name of listNames) {
                const listId = uid();
                await listActions.addList(listId, name)(dispatch);
                lists.push(listId);
            }
            dispatch(
                addBoard(
                    _id,
                    name,
                    description,
                    lists,
                    lists[2],
                    lists[3],
                    createdTime,
                    normalizedMarks
                )
            );

            const cardId = uid();
            await cardActions.addCard(
                cardId,
                lists[1],
                t('kanban.demoCard.welcome'),
                t('kanban.demoCard.content')
            )(dispatch);
            await db.insert({
                ...defaultBoard,
                _id,
                description,
                name,
                lists,
                createdTime,
                lastVisitTime: new Date().getTime(),
                focusedList: lists[2],
                doneList: lists[3],
                ...normalizedMarks,
            } as KanbanBoard);
        },

    setLastVisitTime: (_id: string, time: number) => async (dispatch: Dispatch) => {
        dispatch(setLastVisitTime(_id, time));
        await db.update({ _id }, { $set: { lastVisitTime: time } });
    },

    moveCard:
        (fromListId: string, toListId: string, fromIndex: number, toIndex: number) =>
        async (dispatch: Dispatch, getState: () => RootState) => {
            // The list thunk resolves the drag indexes against the store before
            // writing, so it needs the same `getState` the store handed us.
            await listActions.moveCard(
                fromListId,
                toListId,
                fromIndex,
                toIndex
            )(dispatch, getState);
        },

    editBoard:
        (
            _id: string,
            name: string,
            description: string,
            hidden: boolean,
            marks?: BoardMarksFields
        ) =>
        async (dispatch: Dispatch) => {
            const normalizedMarks = marks === undefined ? undefined : normalizeBoardMarks(marks);
            dispatch(editBoard(_id, name, description, hidden, normalizedMarks));
            const update: { $set: any; $unset?: any } = {
                $set: { name, description, hidden },
            };
            if (normalizedMarks !== undefined) {
                const unset: any = {};
                const applyMark = (field: keyof BoardMarksFields) => {
                    if (normalizedMarks[field] !== undefined) {
                        update.$set[field] = normalizedMarks[field];
                    } else {
                        unset[field] = '';
                    }
                };
                applyMark('icon');
                applyMark('color');
                applyMark('colorStyle');
                if (Object.keys(unset).length > 0) {
                    update.$unset = unset;
                }
            }
            await db.update({ _id }, update);
        },

    setPin: (_id: string, pin: boolean) => async (dispatch: Dispatch) => {
        dispatch(setPin(_id, pin));
        await db.update({ _id }, { $set: { pin } });
    },

    setDistractionList:
        (_id: string, distractionList?: DistractingRow[]) => async (dispatch: Dispatch) => {
            dispatch(setDistractionList(_id, distractionList));
            await db.update({ _id }, { $set: { distractionList } });
        },

    setCardView: (_id: string, cardView: CardView) => async (dispatch: Dispatch) => {
        dispatch(setCardView(_id, cardView));
        await db.update({ _id }, { $set: { cardView } });
    },
};

export type BoardActionTypes = { [key in keyof typeof actions]: (typeof actions)[key] };
