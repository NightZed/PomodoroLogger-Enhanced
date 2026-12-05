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

    const load = React.useCallback(
        async (offset: number): Promise<void> => {
            if (cardId === undefined) {
                setSessions([]);
                setTotal(0);
                return;
            }

            setLoading(true);
            try {
                const result = await window.api.listCardSessions({
                    cardId,
                    offset,
                    limit: CARD_SESSIONS_PAGE_SIZE,
                });
                setTotal(result.total);
                setSessions((current) =>
                    offset === 0 ? result.sessions : current.concat(result.sessions)
                );
            } catch {
                // A failed refresh is not a reason to blank the list on screen.
            } finally {
                setLoading(false);
            }
        },
        [cardId]
    );

    React.useEffect(() => {
        if (!open) {
            return;
        }
        setSessions([]);
        setTotal(0);
        void load(0);
    }, [open, load]);

    const loadMore = React.useCallback(() => load(sessions.length), [load, sessions.length]);

    const loadRecord = React.useCallback(
        async (id: string): Promise<PomodoroRecord | undefined> =>
            ((await dbs.sessionDB.findOne({ _id: id })) as PomodoroRecord | null) ?? undefined,
        []
    );

    return {
        sessions,
        total,
        hasMore: sessions.length < total,
        loading,
        loadMore,
        loadRecord,
    };
};
