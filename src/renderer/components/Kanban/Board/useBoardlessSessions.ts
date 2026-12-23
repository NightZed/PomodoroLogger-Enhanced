import { usePagedSessions } from '../../SessionEditor/usePagedSessions';
import type { PagedSessionsState } from '../../SessionEditor/usePagedSessions';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the boardless list; "load more" appends the next one. */
export const BOARDLESS_PAGE_SIZE = 100;

/** The only scope this list ever has, so the page never mixes with another. */
const BOARDLESS_KEY = 'boardless';

export type BoardlessSessionsState = PagedSessionsState<SessionSummary>;

/**
 * Reads the sessions whose board is missing or gone, a page at a time.
 *
 * `enabled` is false while a board is open: the overview's list is the only
 * place that shows these sessions, so the query waits until it can be used.
 * `revision` is `kanban.unassignedRevision` -- a session edit can give these
 * rows a board, and no card-tree slice would tell this hook.
 */
export const useBoardlessSessions = (revision: number, enabled: boolean): BoardlessSessionsState =>
    usePagedSessions<SessionSummary>({
        listKey: BOARDLESS_KEY,
        enabled,
        revision,
        pageSize: BOARDLESS_PAGE_SIZE,
        fetchPage: (_listKey, offset, limit) => window.api.listBoardlessSessions({ offset, limit }),
    });
