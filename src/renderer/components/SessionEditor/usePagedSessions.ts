import * as React from 'react';
import { dbs } from '../../dbs';
import type { PomodoroRecord } from '../../monitor/type';

/** One page of a session list, in the shape both IPC queries return. */
export interface SessionPage<T> {
    total: number;
    sessions: T[];
}

export interface PagedSessionsState<T> {
    rows: T[];
    total: number;
    /** Re-reads the first page, replacing what is on screen. */
    reload: () => Promise<void>;
    /** Appends the next page; the rows already shown stay. */
    loadMore: () => Promise<void>;
    /** The first page is in flight (or about to be); the empty text waits. */
    loading: boolean;
    /** The first page failed; say so instead of "nothing here". */
    failed: boolean;
    loadingMore: boolean;
    hasMore: boolean;
    /**
     * One session with its app/title detail, for the Sankey chart. The lists
     * only carry summaries (that is what keeps a page cheap), so the chart
     * reads the row back by id when the user asks for it.
     */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
}

export interface PagedSessionsOptions<T> {
    /**
     * Identifies the list (a card, a board, a fixed scope). A new value drops
     * the loaded rows at once and reads the first page again. Not called
     * `key`: the options object is spread into JSX in tests, where `key` is
     * React's own field.
     */
    listKey: string | undefined;
    /** False while the list is not on screen (a closed dialog, another page). */
    enabled?: boolean;
    /**
     * Bump to re-read the first page after a write changed which rows belong.
     * The card tree cannot signal that: editing a title touches the same slice
     * as deleting a card, and one of them moves sessions.
     */
    revision?: number;
    pageSize: number;
    /**
     * Reads one page. The current list key is passed in rather than captured,
     * so a wrapper never has to assert that its id is defined.
     */
    fetchPage: (listKey: string, offset: number, limit: number) => Promise<SessionPage<T>>;
}

/** Reads one session with its app detail; shared by every session list. */
export const loadSessionRecord = async (id: string): Promise<PomodoroRecord | undefined> =>
    ((await dbs.sessionDB.findOne({ _id: id })) as PomodoroRecord | null) ?? undefined;

/**
 * The paging state machine behind every session list: the History day editor
 * reads its day at once, a card's dialog, a board's unassigned list and the
 * overview's projectless list all read page by page.
 *
 * The rows on screen are gated on `loadedFor`: another card or board never
 * shows the previous one's rows for a frame, and a closed dialog shows none.
 * Later pages append; a replaced list starts over. Responses carry a request
 * number so a page that `reload` has already replaced cannot land.
 */
export const usePagedSessions = <T>(options: PagedSessionsOptions<T>): PagedSessionsState<T> => {
    const { listKey, enabled = true, revision = 0, pageSize } = options;
    const [rows, setRows] = React.useState<T[]>([]);
    const [total, setTotal] = React.useState(0);
    /** Which key the rows belong to; a stale list is never shown. */
    const [loadedFor, setLoadedFor] = React.useState<string | undefined>(undefined);
    const [failed, setFailed] = React.useState(false);
    const [loadingMore, setLoadingMore] = React.useState(false);
    /** Drops responses from a page that `reload` has already replaced. */
    const requestRef = React.useRef(0);
    /**
     * A first page is on its way. It is not `loading`: a revision refresh
     * keeps the current rows on screen, so `loading` stays false while that
     * first page is being replaced.
     */
    const firstPageRef = React.useRef(false);
    /** Guards a double click before `loadingMore` reaches the button. */
    const loadingMoreRef = React.useRef(false);
    /**
     * Read through a ref: the query is a fresh closure on every render, while
     * the effects below must only re-run when the key or the revision changes.
     * Updated in an effect rather than during render, so a render React throws
     * away cannot leave its query behind; declared first so it lands before
     * the read that follows it in the same commit.
     */
    const fetchPageRef = React.useRef(options.fetchPage);
    React.useEffect(() => {
        fetchPageRef.current = options.fetchPage;
    }, [options.fetchPage]);

    const load = React.useCallback(
        async (offset: number): Promise<void> => {
            if (!enabled || listKey === undefined) {
                // Invalidate anything in flight: the old list's page must not
                // land after the list has been cleared.
                requestRef.current += 1;
                firstPageRef.current = false;
                setRows([]);
                setTotal(0);
                setLoadedFor(undefined);
                setFailed(false);
                return;
            }

            const request = ++requestRef.current;
            const firstPage = offset === 0;
            if (firstPage) {
                firstPageRef.current = true;
                setFailed(false);
            }
            try {
                const page = await fetchPageRef.current(listKey, offset, pageSize);
                if (request !== requestRef.current) {
                    return;
                }
                setTotal(page.total);
                setRows((current) => (firstPage ? page.sessions : current.concat(page.sessions)));
                setLoadedFor(listKey);
            } catch {
                if (request !== requestRef.current) {
                    return;
                }
                // A failed later page keeps what is on screen: blanking the
                // list would also drop the draft rows built from it. Only the
                // first page has nothing to keep.
                if (firstPage) {
                    setRows([]);
                    setTotal(0);
                    setLoadedFor(listKey);
                    setFailed(true);
                }
            } finally {
                if (request === requestRef.current && firstPage) {
                    firstPageRef.current = false;
                }
            }
        },
        [enabled, listKey, pageSize]
    );

    const reload = React.useCallback(() => load(0), [load]);

    const shown = enabled && listKey !== undefined && loadedFor === listKey;
    // The gate also covers the frame before the effect starts the request: the
    // first paint is already "loading", so the empty text never flashes.
    const loading = enabled && listKey !== undefined && loadedFor !== listKey;

    const loadMore = React.useCallback(async (): Promise<void> => {
        // Appending now would send an offset from the list that is about to be
        // replaced, and the request would also cancel that first page.
        if (!shown || firstPageRef.current || loadingMoreRef.current) {
            return;
        }
        loadingMoreRef.current = true;
        setLoadingMore(true);
        try {
            await load(rows.length);
        } finally {
            loadingMoreRef.current = false;
            setLoadingMore(false);
        }
    }, [shown, load, rows.length]);

    React.useEffect(() => {
        void reload();
    }, [reload, revision]);

    return {
        rows: shown ? rows : [],
        total: shown ? total : 0,
        reload,
        loadMore,
        loading,
        failed: shown && failed,
        loadingMore,
        hasMore: shown && rows.length < total,
        loadRecord: loadSessionRecord,
    };
};
