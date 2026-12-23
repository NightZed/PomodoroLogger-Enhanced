import * as React from 'react';
import { SessionEditor } from '../../SessionEditor/SessionEditor';
import { useI18n } from '../../../i18n';
import { formatDayTime } from '../../../utils';
import type { PomodoroRecord } from '../../../monitor/type';
import type { CardsState } from '../Card/action';
import type { KanbanBoardState } from '../Board/action';
import type { SessionEditsResult, SessionSummary } from '../../../../shared/sessionEdits';

export interface BoardlessSessionsPanelProps {
    open: boolean;
    onClose: () => void;
    /** Sessions whose `boardId` is missing or points at a gone board. */
    rows: SessionSummary[];
    total: number;
    hasMore: boolean;
    /** The first page is in flight; the empty text waits for it. */
    loading: boolean;
    /** The first page failed; say so instead of "nothing here". */
    failed: boolean;
    loadingMore: boolean;
    onLoadMore: () => void;
    /** Copies the transaction's card/board state into the store. */
    applyEdits: (result: SessionEditsResult) => void;
    cards: CardsState;
    boards: KanbanBoardState;
    /** Reads one session with its app detail; the list rows are summaries. */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
    /** Opens the fullscreen Sankey overlay for that session. */
    chooseRecord: (record: PomodoroRecord) => void;
}

/**
 * The overview's "no board" dialog: the shared `SessionEditor` over the
 * sessions no board page can reach. Picking a board in the left column is
 * the main action; after a save the session leaves this list and shows up in
 * that board's unassigned list.
 */
export const BoardlessSessionsPanel = (props: BoardlessSessionsPanelProps) => {
    const { t } = useI18n();

    return (
        <SessionEditor
            open={props.open}
            title={t('kanban.boardless.title')}
            sessions={props.rows}
            listKey="boardless"
            boards={props.boards}
            cards={props.cards}
            applyEdits={props.applyEdits}
            chooseRecord={props.chooseRecord}
            loadRecord={props.loadRecord}
            hasMore={props.hasMore}
            loadingMore={props.loadingMore}
            remaining={props.total - props.rows.length}
            onLoadMore={props.onLoadMore}
            timeLabel={formatDayTime}
            wideTime
            emptyLabel={
                props.failed ? t('kanban.boardless.loadFailed') : t('kanban.boardless.empty')
            }
            showFilters={false}
            initialLoading={props.loading}
            onClose={props.onClose}
        />
    );
};
