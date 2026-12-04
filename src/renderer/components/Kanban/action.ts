/* istanbul ignore file */
import { createAction, createReducer } from '@reduxjs/toolkit';
import { actions as boardActions } from './Board/action';
import { actions as timerActions } from '../Timer/action';
import { applyKanbanDeletion } from './deletion';
import { applyFinishedSession } from './finishedSession';
import { applySessionEditsResult } from './sessionEdits';
import { applyKanbanSnapshot } from './snapshot';
import { applyDataRepair } from './dataRepair';
import { Dispatch } from 'redux';
import dbs from '../../dbs';
import { AsyncDB } from '../../../utils/dbHelper';

export type SortType = 'recent' | 'alpha' | 'due' | 'spent' | 'remaining' | 'created';
export type SortDirection = 'asc' | 'desc';
const settingDB = new AsyncDB(dbs.settingDB);
const validSortTypes: SortType[] = ['recent', 'alpha', 'due', 'spent', 'remaining', 'created'];
const validSortDirections: SortDirection[] = ['asc', 'desc'];
export interface KanbanState {
    sortedBy: SortType;
    sortDirection: SortDirection;
    chosenBoardId?: string;
    editCard: {
        isEditing: boolean;
        _id?: string;
        listId: string;
    };
    isSearching: boolean;
    /** The card search query; `undefined` means no filter. */
    searchReg?: string;
    /** Whether `searchReg` is a regular expression instead of literal text. */
    searchRegex: boolean;
    configuringBoardId?: string;
    /**
     * Bumped by every write that can move a session between a card and none:
     * a delete cascade, a finished pomodoro, a session edit, a snapshot reload
     * or a data repair. The header's unassigned count re-reads on this value;
     * the card tree alone cannot signal it, since editing a title touches the
     * same slices without moving a session.
     */
    unassignedRevision: number;
}

const defaultState: KanbanState = {
    isSearching: false,
    searchRegex: false,
    sortedBy: 'recent',
    sortDirection: 'asc',
    unassignedRevision: 0,
    editCard: {
        isEditing: false,
        listId: '',
    },
};

const setIsSearching = createAction('[KANBAN]SET_IS_SEARCHING', (isSearching: boolean) => ({
    payload: isSearching,
}));

const setConfiguringBoardId = createAction('[KANBAN]CONFIGURING_BOARD_ID', (_id?: string) => ({
    payload: { _id },
}));

const setChosenBoardId = createAction('[KANBAN]SET_CHOSEN_BOARD_ID', (_id?: string) => ({
    payload: { _id },
}));

const setSortedBy = createAction('[KANBAN]SET_SORTED_BY', (sortedBy: SortType) => ({
    payload: { sortedBy },
}));

const setSortDirection = createAction(
    '[KANBAN]SET_SORT_DIRECTION',
    (sortDirection: SortDirection) => ({ payload: { sortDirection } })
);

const setEditCard = createAction(
    '[KANBAN]EDIT_CARD',
    (isEditing: boolean, listId: string, _id?: string) => ({ payload: { isEditing, _id, listId } })
);

const setSearchReg = createAction('[KANBAN]SET_SEARCH_REG', (reg?: string) => ({
    payload: { reg },
}));

const setSearchRegex = createAction('[KANBAN]SET_SEARCH_REGEX', (enabled: boolean) => ({
    payload: { enabled },
}));

export const actions = {
    setEditCard,
    setSearchReg,
    setSearchRegex,
    setIsSearching,
    setConfiguringBoardId,
    setSortedBy: (sortedBy: SortType) => async (dispatch: Dispatch) => {
        dispatch(setSortedBy(sortedBy));
        await settingDB.update({ name: 'setting' }, { $set: { sortedBy } }, { upsert: true });
    },
    setSortDirection: (sortDirection: SortDirection) => async (dispatch: Dispatch) => {
        dispatch(setSortDirection(sortDirection));
        await settingDB.update({ name: 'setting' }, { $set: { sortDirection } }, { upsert: true });
    },
    fetchSortState: () => async (dispatch: Dispatch) => {
        const settings = await settingDB.findOne({ name: 'setting' });
        if (settings != null) {
            if (validSortTypes.includes(settings.sortedBy)) {
                dispatch(setSortedBy(settings.sortedBy));
            }
            if (validSortDirections.includes(settings.sortDirection)) {
                dispatch(setSortDirection(settings.sortDirection));
            }
        }
    },
    setChosenBoardId: (_id: string | undefined) => async (dispatch: Dispatch) => {
        dispatch(setChosenBoardId(_id));
        if (_id) {
            await boardActions.setLastVisitTime(_id, new Date().getTime())(dispatch);
        }
    },
    focusOn: (_id: string) => (dispatch: Dispatch) => {
        dispatch(timerActions.setBoardId(_id));
    },
};

/** One bump for every write that can move a session between a card and none. */
const bumpUnassignedRevision = (state: KanbanState): KanbanState => ({
    ...state,
    unassignedRevision: state.unassignedRevision + 1,
});

export type KanbanActionTypes = { [key in keyof typeof actions]: (typeof actions)[key] };
export const reducer = createReducer<KanbanState>(defaultState, (builder) => {
    builder
        .addCase(setChosenBoardId, (state, { payload: { _id } }) => {
            return {
                ...state,
                chosenBoardId: _id,
                searchReg: undefined,
            };
        })
        .addCase(setEditCard, (state, { payload: { _id, isEditing, listId } }) => {
            return {
                ...state,
                editCard: {
                    _id,
                    isEditing,
                    listId,
                },
            };
        })
        .addCase(setSortedBy, (state, { payload: { sortedBy } }) => ({
            ...state,
            sortedBy,
        }))
        .addCase(setSortDirection, (state, { payload: { sortDirection } }) => ({
            ...state,
            sortDirection,
        }))
        .addCase(setSearchReg, (state, { payload: { reg } }) => ({
            ...state,
            searchReg: reg || undefined,
        }))
        .addCase(setSearchRegex, (state, { payload: { enabled } }) => ({
            ...state,
            searchRegex: enabled,
        }))
        .addCase(setConfiguringBoardId, (state, { payload: { _id } }) => ({
            ...state,
            configuringBoardId: _id,
        }))
        .addCase(setIsSearching, (state, { payload }) => ({
            ...state,
            isSearching: payload,
        }))
        .addCase(applyKanbanDeletion, bumpUnassignedRevision)
        // A pomodoro credited to a card leaves the unassigned list untouched;
        // only the card-less ones need the (whole-table) count re-read.
        .addCase(applyFinishedSession, (state, { payload }) =>
            payload.card === undefined ? bumpUnassignedRevision(state) : state
        )
        .addCase(applySessionEditsResult, bumpUnassignedRevision)
        .addCase(applyKanbanSnapshot, bumpUnassignedRevision)
        .addCase(applyDataRepair, bumpUnassignedRevision);
});
