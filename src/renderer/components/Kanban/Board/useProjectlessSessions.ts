import * as React from 'react';
import { dbs } from '../../../dbs';
import type { PomodoroRecord } from '../../../monitor/type';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the projectless list; "load more" appends the next one. */
export const PROJECTLESS_PAGE_SIZE = 100;

export interface ProjectlessSessionsState {
    rows: SessionSummary[];
    total: number;
    /** Re-reads the first page, replacing what is on screen. */
    reload: () => Promise<void>;
    loadMore: () => Promise<void>;
    /** The first page is in flight (or about to be); the empty text waits. */
    loading: boolean;
    /** The first page failed; show that instead of "nothing here". */
    failed: boolean;
    loadingMore: boolean;
    hasMore: boolean;
    /**
     * One session with its app/title detail, for the Sankey chart. The list
     * only carries a summary, so the chart reads the row back by id.
     */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
}

/**
 * Reads the sessions whose project is missing or gone, a page at a time.
 *
 * `enabled` is false while a board is open: the overview's list is the only
 * place that shows these sessions, so the query waits until it can be used.
 * `revision` is `kanban.unassignedRevision` -- a session edit can give these
 * rows a project, and no card-tree slice would tell this hook.
 */
export const useProjectlessSessions = (
    revision: number,
    enabled: boolean
): ProjectlessSessionsState => {
    const [rows, setRows] = React.useState<SessionSummary[]>([]);
    const [total, setTotal] = React.useState(0);
    /** Whether `rows` belongs to the current `enabled` state. */
    const [loaded, setLoaded] = React.useState(false);
    const [failed, setFailed] = React.useState(false);
    const [loadingMore, setLoadingMore] = React.useState(false);
    /** Drops responses from a page that `reload` has already replaced. */
    const requestRef = React.useRef(0);

    const load = React.useCallback(
        async (offset: number): Promise<void> => {
            if (!enabled) {
                requestRef.current += 1;
                setRows([]);
                setTotal(0);
                setLoaded(false);
                setFailed(false);
                return;
            }

            const request = ++requestRef.current;
            const firstPage = offset === 0;
            if (firstPage) {
                setFailed(false);
            }
            try {
                const result = await window.api.listProjectlessSessions({
                    offset,
                    limit: PROJECTLESS_PAGE_SIZE,
                });
                if (request !== requestRef.current) {
                    return;
                }
                setTotal(result.total);
                setRows((current) =>
                    offset === 0 ? result.sessions : current.concat(result.sessions)
                );
                setLoaded(true);
            } catch {
                if (request !== requestRef.current) {
                    return;
                }
                // A failed later page keeps what is on screen: blanking the
                // list would drop the draft rows built from it.
                if (firstPage) {
                    setRows([]);
                    setTotal(0);
                    setLoaded(true);
                    setFailed(true);
                }
            }
        },
        [enabled]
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

    const current = enabled && loaded ? rows : [];
    // `loaded` also covers the frame before the effect starts the request: the
    // first paint is already "loading", so the empty text never flashes.
    const loading = enabled && !loaded;

    return {
        rows: current,
        total: enabled && loaded ? total : 0,
        reload,
        loadMore,
        loading,
        failed: enabled && loaded && failed,
        loadingMore,
        hasMore: current.length < (enabled && loaded ? total : 0),
        loadRecord,
    };
};
