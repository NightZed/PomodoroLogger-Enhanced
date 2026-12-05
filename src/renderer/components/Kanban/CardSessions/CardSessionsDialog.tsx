import * as React from 'react';
import { connect } from 'react-redux';
import type { Dispatch } from 'redux';
import { SessionEditor } from '../../SessionEditor/SessionEditor';
import { useCardSessions } from './useCardSessions';
import { useI18n } from '../../../i18n';
import { formatDayTime } from '../../../utils';
import { actions as timerActions } from '../../Timer/action';
import { applySessionEditsAndRefresh } from '../../../dataReload';
import type { RootState } from '../../../reducers';
import type { PomodoroRecord } from '../../../monitor/type';
import type { CardsState } from '../Card/action';
import type { KanbanBoardState } from '../Board/action';
import type { SessionEditsResult } from '../../../../shared/sessionEdits';

export interface CardSessionsDialogProps {
    open: boolean;
    cardId?: string;
    onClose: () => void;
}

interface Props extends CardSessionsDialogProps {
    boards: KanbanBoardState;
    cards: CardsState;
    /** Copies the transaction's card/board state into the store. */
    applyEdits: (result: SessionEditsResult) => void;
    /** Opens the fullscreen Sankey overlay for one session. */
    chooseRecord: (record: PomodoroRecord) => void;
}

/**
 * The card editor's "manage pomodoros" dialog: the generic `SessionEditor`
 * over one card's sessions, paged 100 at a time.
 *
 * The card editor itself stays open underneath, so a save updates the card in
 * the store and the editor's pomodoro count / spent time follow without
 * closing what the user was writing.
 */
const CardSessionsDialogInner = (props: Props) => {
    const { t } = useI18n();
    const { rows, total, hasMore, loading, failed, loadingMore, loadMore, loadRecord } =
        useCardSessions(props.cardId, props.open);
    const cardTitle = props.cardId === undefined ? '' : (props.cards[props.cardId]?.title ?? '');

    return (
        <SessionEditor
            open={props.open}
            title={t('kanban.cardSessions.title', cardTitle)}
            sessions={rows}
            listKey={props.cardId}
            boards={props.boards}
            cards={props.cards}
            applyEdits={props.applyEdits}
            chooseRecord={props.chooseRecord}
            loadRecord={loadRecord}
            hasMore={hasMore}
            loadingMore={loadingMore}
            remaining={total - rows.length}
            onLoadMore={() => {
                void loadMore();
            }}
            timeLabel={formatDayTime}
            wideTime
            emptyLabel={
                failed ? t('kanban.cardSessions.loadFailed') : t('kanban.cardSessions.empty')
            }
            showFilters={false}
            initialLoading={loading}
            onClose={props.onClose}
        />
    );
};

export const CardSessionsDialog = connect(
    (state: RootState) => ({
        boards: state.kanban.boards,
        cards: state.kanban.cards,
    }),
    (dispatch: Dispatch) => ({
        applyEdits: (result: SessionEditsResult) =>
            dispatch(applySessionEditsAndRefresh(result) as any),
        chooseRecord: (record: PomodoroRecord) => dispatch(timerActions.setChosenRecord(record)),
    })
)(CardSessionsDialogInner);
