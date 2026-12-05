import * as React from 'react';
import { SessionEditor } from '../../SessionEditor/SessionEditor';
import { useI18n } from '../../../i18n';
import { formatDayTime } from '../../../utils';
import type { PomodoroRecord } from '../../../monitor/type';
import type { CardsState } from '../Card/action';
import type { KanbanBoardState } from '../Board/action';
import type { SessionEditsResult, SessionSummary } from '../../../../shared/sessionEdits';

export interface UnassignedPanelProps {
    boardId: string;
    boardName: string;
    open: boolean;
    onClose: () => void;
    /** The page's unassigned list, read by `useUnassignedSessions`. */
    rows: SessionSummary[];
    total: number;
    hasMore: boolean;
    /** The first page is in flight; the empty text waits for it. */
    loading: boolean;
    /** The first page failed; say so instead of "nothing is waiting". */
    failed: boolean;
    loadingMore: boolean;
    onLoadMore: () => void;
    /** Copies the transaction's card/board state into the store. */
    applyEdits: (result: SessionEditsResult) => void;
    cards: CardsState;
    /** Names a row's project, and the choices in the project picker. */
    boards: KanbanBoardState;
    /** Reads one session with its app detail; the list rows are summaries. */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
    /** Opens the fullscreen Sankey overlay for that session. */
    chooseRecord: (record: PomodoroRecord) => void;
}

/**
 * The board's "unassigned pomodoros" dialog.
 *
 * It is the shared `SessionEditor` over one board's unassigned list: rows,
 * draft, pickers, the discard/confirm copy and closing after a save are the
 * same as the History day editor and a card's session list. Only the data
 * source, the title and the empty text differ.
 */
export const UnassignedPanel = (props: UnassignedPanelProps) => {
    const { t } = useI18n();

    return (
        <SessionEditor
            open={props.open}
            title={t('kanban.unassigned.title', props.boardName)}
            sessions={props.rows}
            listKey={props.boardId}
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
                props.failed ? t('kanban.unassigned.loadFailed') : t('kanban.unassigned.empty')
            }
            showFilters={false}
            initialLoading={props.loading}
            onClose={props.onClose}
        />
    );
};
