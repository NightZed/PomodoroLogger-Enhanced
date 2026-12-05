import * as React from 'react';
import { connect } from 'react-redux';
import type { Dispatch } from 'redux';
import { SessionEditor } from '../SessionEditor/SessionEditor';
import { useI18n } from '../../i18n';
import { formatTimeYMD } from '../Visualization/Timeline';
import { actions as timerActions } from '../Timer/action';
import { applySessionEditsAndRefresh } from '../../dataReload';
import type { RootState } from '../../reducers';
import type { PomodoroRecord } from '../../monitor/type';
import type { CardsState } from '../Kanban/Card/action';
import type { KanbanBoardState } from '../Kanban/Board/action';
import type { SessionEditsResult } from '../../../shared/sessionEdits';

export interface SessionDayEditorProps {
    open: boolean;
    records: PomodoroRecord[];
    onClose: () => void;
    onSaved: () => void;
}

interface Props extends SessionDayEditorProps {
    boards: KanbanBoardState;
    cards: CardsState;
    /** Copies the transaction's card/board state into the store. */
    applyEdits: (result: SessionEditsResult) => void;
    /** Opens the fullscreen Sankey overlay for one session. */
    chooseRecord: (record: PomodoroRecord) => void;
}

/**
 * The History page's day editor: the whole day arrives at once, so this is the
 * generic `SessionEditor` with a date title and no paging. Everything the
 * dialog does (draft, pickers, transaction) lives in the shared component.
 */
const SessionDayEditorInner = (props: Props) => {
    const { t } = useI18n();
    const day = props.records.length > 0 ? formatTimeYMD(props.records[0].startTime) : '';

    return (
        <SessionEditor
            open={props.open}
            title={t('history.sessionEditor.title', day)}
            sessions={props.records}
            listKey={day}
            boards={props.boards}
            cards={props.cards}
            applyEdits={props.applyEdits}
            chooseRecord={props.chooseRecord}
            onClose={props.onClose}
            onSaved={props.onSaved}
        />
    );
};

export const SessionDayEditor = connect(
    (state: RootState) => ({
        boards: state.kanban.boards,
        cards: state.kanban.cards,
    }),
    (dispatch: Dispatch) => ({
        applyEdits: (result: SessionEditsResult) =>
            dispatch(applySessionEditsAndRefresh(result) as any),
        chooseRecord: (record: PomodoroRecord) => dispatch(timerActions.setChosenRecord(record)),
    })
)(SessionDayEditorInner);
