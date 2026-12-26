import type { Card, KanbanBoard, List } from '../renderer/components/Kanban/type';

/**
 * One card the sweep can offer to restore or delete.
 *
 * `listTitle` is set when an orphan list still names the card: that is the
 * shape left behind by the old "delete the board row only" behaviour. Without
 * it the card is not named by any list at all, which is what a crash in the
 * middle of a cross-list drag, or a hand-edited import, leaves behind.
 */
export type CardIssue = {
    _id: string;
    title: string;
    spentHours: number;
    sessionCount: number;
} & (
    | {
          /** No list names the card (crash mid-drag, import, hand-edited file). */
          listTitle?: undefined;
          listId?: undefined;
      }
    | {
          /** The orphan list that still names the card (old board/list deletions). */
          listTitle: string;
          listId: string;
      }
);

/** A list no `board.lists` names. Its board name is gone, not recoverable. */
export interface ListIssue {
    _id: string;
    title: string;
}

/** Move rows whose card or either end list no longer exists. */
export interface MoveIssue {
    total: number;
    /** Distinct cards those rows mention, for the one-line summary. */
    cardCount: number;
}

/**
 * One id an array still names but should not.
 *
 * Dead ids and duplicates have no row left to read a title from, so the id is
 * all the dialog can show. `times` is how often the array names it; 2+ means
 * the entry is repeated rather than merely dead.
 */
export interface DanglingRefId {
    id: string;
    times: number;
}

/**
 * An array that names rows which no longer exist, or names one twice.
 * `kind` decides which owner carries it.
 */
export interface DanglingRefIssue {
    kind: 'listCards' | 'boardLists' | 'cardSessions';
    ownerId: string;
    ownerTitle: string;
    /** Entries that would be dropped: dead ids plus duplicates. */
    count: number;
    /**
     * The distinct ids behind `count`, in first-seen order. `count` can be
     * larger than `ids.length` when an id is repeated or appears several
     * times after being deleted.
     */
    ids: DanglingRefId[];
}

/**
 * One pomodoro whose card places it on a live board that its `boardId` does
 * not name. Repairing it copies the card's board onto the session.
 */
export interface FixableInvalidBoardSession {
    _id: string;
    startTime: number;
    boardId: string;
    boardName: string;
}

/**
 * One pomodoro whose cards cannot agree on a live board: none of them is in a
 * live list, or they sit on different boards. Only handling those cards
 * (restore or delete) can place it.
 */
export interface BlockedInvalidBoardSession {
    _id: string;
    startTime: number;
    cards: { _id: string; title: string }[];
    reason: 'detached' | 'orphan' | 'ambiguous';
}

export interface InvalidBoardSessionsReport {
    fixable: FixableInvalidBoardSession[];
    blocked: BlockedInvalidBoardSession[];
}

export interface DataIssuesReport {
    /** Cards still named by an orphan list (old board/list deletions). */
    detachedCards: CardIssue[];
    /** Cards no list names at all (drag crash, import, hand-edited file). */
    orphanCards: CardIssue[];
    /** Lists no board owns. */
    lists: ListIssue[];
    moves: MoveIssue;
    dangling: DanglingRefIssue[];
    /**
     * Sessions whose app breakdown disagrees with their own total, by
     * direction. Counts only: the calibration dialog scans for itself, so the
     * check never needs to carry the per-session preview. Optional so older
     * reports (and test fixtures written before it existed) stay valid; the
     * scan always fills it.
     */
    appHours?: { over: number; under: number };
    /**
     * Pomodoros a card still counts whose `boardId` is missing or names a dead
     * board. Optional for the same reason as `appHours`; the scan fills it.
     */
    invalidBoardSessions?: InvalidBoardSessionsReport;
}

/**
 * What the dialog asks for. Every field is a subset of what the scan reported;
 * ids that no longer exist are ignored, so a stale dialog cannot fail.
 */
export interface DataRepairPayload {
    cardIds: string[];
    listIds: string[];
    removeOrphanMoves: boolean;
    /** Lists whose `cards` array should lose dead and duplicate entries. */
    listCardRefIds: string[];
    /** Boards whose `lists` array should lose dead and duplicate entries. */
    boardListRefIds: string[];
    /** Cards whose `sessionIds` array should lose dead and duplicate entries. */
    cardSessionRefIds: string[];
    /**
     * Invalid-board pomodoros to align to the board of the card that names
     * them. Ids that are no longer fixable (or never were) are ignored.
     */
    boardSessionIds: string[];
}

/**
 * Final state of everything the transaction touched. The renderer replaces
 * these rows wholesale: a repair can delete cards and lists, rewrite one list's
 * `cards` while another keeps its array untouched, and fix a card's hours in
 * the same call.
 */
export interface DataRepairResult {
    removedCards: string[];
    removedLists: string[];
    updatedCards: { [id: string]: Card };
    updatedLists: { [id: string]: List };
    updatedBoards: { [id: string]: KanbanBoard };
    removedMoves: number;
    /** Dead and duplicate entries dropped from owner arrays. */
    repairedRefs: number;
    /** Pomodoros whose `boardId` was aligned to their card's board. */
    fixedBoardSessions: number;
}
