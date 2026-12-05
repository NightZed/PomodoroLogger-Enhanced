import { usePagedSessions } from '../../SessionEditor/usePagedSessions';
import type { PagedSessionsState } from '../../SessionEditor/usePagedSessions';
import type { SessionSummary } from '../../../../shared/sessionEdits';

/** One page of the unassigned list; "load more" appends the next one. */
export const UNASSIGNED_PAGE_SIZE = 100;

export type UnassignedSessionsState = PagedSessionsState<SessionSummary>;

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
): UnassignedSessionsState =>
    usePagedSessions<SessionSummary>({
        listKey: boardId,
        revision,
        pageSize: UNASSIGNED_PAGE_SIZE,
        fetchPage: (listKey, offset, limit) =>
            window.api.listUnassignedSessions({ boardId: listKey, offset, limit }),
    });
