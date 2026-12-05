import * as React from 'react';
import { dbs } from '../../../dbs';
import type { PomodoroRecord } from '../../../monitor/type';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the card's sessions; "load more" appends the next one. */
export const CARD_SESSIONS_PAGE_SIZE = 100;

export interface CardSessionsState {
    sessions: SessionSummary[];
    total: number;
    hasMore: boolean;
    loading: boolean;
    loadMore: () => Promise<void>;
    /**
     * One session with its app/title detail, for the Sankey chart. The list
     * only carries a summary, so the chart reads the row back by id.
     */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
}

/**
 * Reads the sessions one card counts, a page at a time.
 *
 * Kept outside the dialog so the card editor only has to open it and the
 * query stays testable without a store. Pages append instead of replacing:
 * the dialog keeps its draft rows, so a later page must not drop earlier
 * ones.
 */
export const useCardSessions = (cardId: string | undefined, open: boolean): CardSessionsState => {
    const [sessions, setSessions] = React.useState<SessionSummary[]>([]);
    const [total, setTotal] = React.useState(0);
    const [loading, setLoading] = React.useState(false);
    /** Which card the rows belong to; a stale list is never shown. */
    const [loadedFor, setLoadedFor] = React.useState<string | undefined>(undefined);
    /** Makes responses from a list that was replaced stop applying. */
    const requestRef = React.useRef(0);

    const load = React.useCallback(
        async (offset: number): Promise<void> => {
            if (cardId === undefined) {
                setSessions([]);
                setTotal(0);
                setLoadedFor(undefined);
                return;
            }

            const request = ++requestRef.current;
            setLoading(true);
            try {
                const result = await window.api.listCardSessions({
                    cardId,
                    offset,
                    limit: CARD_SESSIONS_PAGE_SIZE,
                });
                if (request !== requestRef.current) {
                    return;
                }
                setTotal(result.total);
                setSessions((current) =>
                    offset === 0 ? result.sessions : current.concat(result.sessions)
                );
                setLoadedFor(cardId);
            } catch {
                // A failed refresh is not a reason to blank the list on screen.
            } finally {
                if (request === requestRef.current) {
                    setLoading(false);
                }
            }
        },
        [cardId]
    );

    React.useEffect(() => {
        // Invalidate anything in flight: the next open (or the next card) must
        // not append its page to the previous list.
        requestRef.current += 1;
        setSessions([]);
        setTotal(0);
        setLoadedFor(undefined);
        setLoading(false);
        if (!open) {
            return;
        }
        void load(0);
    }, [open, load]);

    const loadMore = React.useCallback(() => load(sessions.length), [load, sessions.length]);

    const loadRecord = React.useCallback(
        async (id: string): Promise<PomodoroRecord | undefined> =>
            ((await dbs.sessionDB.findOne({ _id: id })) as PomodoroRecord | null) ?? undefined,
        []
    );

    const current = loadedFor === cardId ? sessions : [];
    // `loadedFor` also covers the frame before the effect starts the request:
    // the first paint is already "loading", so the empty text never flashes.
    const firstPagePending = open && loadedFor !== cardId;

    return {
        sessions: current,
        total: loadedFor === cardId ? total : 0,
        hasMore: current.length < (loadedFor === cardId ? total : 0),
        loading: loading || firstPagePending,
        loadMore,
        loadRecord,
    };
};
