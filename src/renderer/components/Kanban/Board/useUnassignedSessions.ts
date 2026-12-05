import * as React from 'react';
import { dbs } from '../../../dbs';
import type { PomodoroRecord } from '../../../monitor/type';
import type { UnassignedSessionSummary } from '../../../../shared/sessionEdits';

/** One page of the unassigned list; "load more" appends the next one. */
export const UNASSIGNED_PAGE_SIZE = 100;

export interface UnassignedSessionsState {
    rows: UnassignedSessionSummary[];
    total: number;
    /** Re-reads the first page, replacing what is on screen. */
    reload: () => Promise<void>;
    loadMore: () => Promise<void>;
    loadingMore: boolean;
    hasMore: boolean;
    /**
     * One session with its app/title detail, for the Sankey chart. The list
     * only carries a summary (that is what keeps a page cheap), so the chart
     * reads the row back by id when the user asks for it.
     */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
}

/**
 * Reads the sessions of one board that no card counts, a page at a time.
 *
 * Kept outside the panel so the board header's count and the panel's list come
 * from the same read, and so the panel itself stays a plain presentational
 * component (easy to test without a store or a live IPC bridge).
 *
 * `revision` is the store's `kanban.unassignedRevision`: deleting a card or a
 * list gives its sessions back to this list, and no slice of the card tree
 * tells the read that (a title edit changes the same slices). Bumping the
 * revision is what turns "the count is stale until the panel is opened" into
 * an immediate update.
 */
export const useUnassignedSessions = (
    boardId: string | undefined,
    revision: number
): UnassignedSessionsState => {
    const [rows, setRows] = React.useState<UnassignedSessionSummary[]>([]);
    const [total, setTotal] = React.useState(0);
    const [loadingMore, setLoadingMore] = React.useState(false);
    /** Drops responses from a page that `reload` has already replaced. */
    const requestRef = React.useRef(0);

    const load = React.useCallback(
        async (offset: number): Promise<void> => {
            if (boardId === undefined) {
                setRows([]);
                setTotal(0);
                return;
            }

            const request = ++requestRef.current;
            try {
                const result = await window.api.listUnassignedSessions({
                    boardId,
                    offset,
                    limit: UNASSIGNED_PAGE_SIZE,
                });
                if (request !== requestRef.current) {
                    return;
                }
                setTotal(result.total);
                setRows((current) =>
                    offset === 0 ? result.sessions : current.concat(result.sessions)
                );
            } catch {
                // A failed refresh is not a reason to blank the list on screen.
            }
        },
        [boardId]
    );

    const reload = React.useCallback(() => load(0), [load]);
    const loadMore = React.useCallback(async (): Promise<void> => {
        setLoadingMore(true);
        try {
            await load(rows.length);
        } finally {
            setLoadingMore(false);
        }
    }, [load, rows.length]);

    const loadRecord = React.useCallback(
        async (id: string): Promise<PomodoroRecord | undefined> =>
            ((await dbs.sessionDB.findOne({ _id: id })) as PomodoroRecord | null) ?? undefined,
        []
    );

    React.useEffect(() => {
        void reload();
    }, [reload, revision]);

    return {
        rows,
        total,
        reload,
        loadMore,
        loadingMore,
        hasMore: rows.length < total,
        loadRecord,
    };
};
