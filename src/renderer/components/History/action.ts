import { createAction, createReducer } from '@reduxjs/toolkit';

export interface HistoryState {
    chosenBoardId?: string;
    expiringKey: string;
}

export const defaultState: HistoryState = {
    expiringKey: '',
};

const setChosenBoardId = createAction('[History]setChosenBoardId', (board?: string) => ({
    payload: board,
}));

const setExpiringKey = createAction('[History]setExpiringKey', (expiringKey: string) => ({
    payload: { expiringKey },
}));

export const actions = {
    setChosenBoardId,
    setExpiringKey,
};

export type HistoryActionCreatorTypes = { [key in keyof typeof actions]: (typeof actions)[key] };
export const reducer = createReducer(defaultState, (builder) => {
    builder
        .addCase(setChosenBoardId, (state, { payload }) => ({
            ...state,
            chosenBoardId: payload,
        }))
        .addCase(setExpiringKey, (state, { payload: { expiringKey } }) => ({
            ...state,
            expiringKey,
        }));
});
