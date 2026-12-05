import { usePagedSessions } from '../../SessionEditor/usePagedSessions';
import type { PagedSessionsState } from '../../SessionEditor/usePagedSessions';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the card's sessions; "load more" appends the next one. */
export const CARD_SESSIONS_PAGE_SIZE = 100;

export type CardSessionsState = PagedSessionsState<SessionSummary>;

/**
 * Reads the sessions one card counts, a page at a time.
 *
 * Kept outside the dialog so the card editor only has to open it and the
 * query stays testable without a store. Pages append instead of replacing:
 * the dialog keeps its draft rows, so a later page must not drop earlier
 * ones.
 */
export const useCardSessions = (cardId: string | undefined, open: boolean): CardSessionsState =>
    usePagedSessions<SessionSummary>({
        listKey: cardId,
        enabled: open,
        pageSize: CARD_SESSIONS_PAGE_SIZE,
        fetchPage: (listKey, offset, limit) =>
            window.api.listCardSessions({ cardId: listKey, offset, limit }),
    });
