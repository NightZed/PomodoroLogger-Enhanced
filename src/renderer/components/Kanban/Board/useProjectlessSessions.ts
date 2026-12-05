import { usePagedSessions } from '../../SessionEditor/usePagedSessions';
import type { PagedSessionsState } from '../../SessionEditor/usePagedSessions';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the projectless list; "load more" appends the next one. */
export const PROJECTLESS_PAGE_SIZE = 100;

/** The only scope this list ever has, so the page never mixes with another. */
const PROJECTLESS_KEY = 'projectless';

export type ProjectlessSessionsState = PagedSessionsState<SessionSummary>;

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
): ProjectlessSessionsState =>
    usePagedSessions<SessionSummary>({
        listKey: PROJECTLESS_KEY,
        enabled,
        revision,
        pageSize: PROJECTLESS_PAGE_SIZE,
        fetchPage: (_listKey, offset, limit) =>
            window.api.listProjectlessSessions({ offset, limit }),
    });
