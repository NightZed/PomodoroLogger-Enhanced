import type {
    BlockedInvalidBoardSession,
    CardIssue,
    DanglingRefId,
    DanglingRefIssue,
    FixableInvalidBoardSession,
    InvalidBoardSessionsReport,
    ListIssue,
} from './dataRepair';

export interface IssueCardInput {
    _id: string;
    title: string;
    sessionIds?: string[];
    spentTimeInHour?: { actual?: number };
}

export interface IssueListInput {
    _id: string;
    title: string;
    cards?: string[];
}

export interface IssueBoardInput {
    _id: string;
    name: string;
    lists?: string[];
}

export interface IssueMoveInput {
    cardId: string;
    fromListId: string;
    toListId: string;
    time?: number;
}

export interface IssueSessionInput {
    _id: string;
    boardId?: string | null;
    startTime?: number;
}

export interface DataIssuesInput<S extends IssueSessionInput = IssueSessionInput> {
    boards: readonly IssueBoardInput[];
    lists: readonly IssueListInput[];
    cards: readonly IssueCardInput[];
    moves: readonly IssueMoveInput[];
    sessions: readonly S[];
}

export type DetachedCardIssue = Extract<CardIssue, { listTitle: string; listId: string }>;

export interface DataIssuesReport<S extends IssueSessionInput = IssueSessionInput> {
    detachedCards: DetachedCardIssue[];
    orphanCards: CardIssue[];
    orphanLists: ListIssue[];
    deadMoves: IssueMoveInput[];
    dangling: DanglingRefIssue[];
    invalidBoardSessions: InvalidBoardSessionsReport;
    boardless: S[];
    unassigned: S[];
}

type CardCore = {
    _id: string;
    title: string;
    spentHours: number;
    sessionCount: number;
};

interface InvalidEntries {
    /** Entries that would be dropped. */
    count: number;
    /** Distinct ids that lose at least one entry, in first-seen order. */
    ids: DanglingRefId[];
}

/**
 * Entries a repair would drop: ids that do not exist, and repeated ids.
 *
 * A dead id is listed once with its total occurrence count, so `id ×3` means
 * the array names it three times while `count` counts all three entries. A
 * live id that appears twice is listed too (the second copy is what gets
 * dropped) with `times: 2`.
 */
const collectInvalid = (
    ids: string[] | undefined,
    exists: (id: string) => boolean
): InvalidEntries => {
    const occurrences = new Map<string, number>();
    const broken = new Set<string>();
    const seen = new Set<string>();
    let count = 0;

    for (const id of ids ?? []) {
        occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
        if (!exists(id)) {
            count += 1;
            broken.add(id);
        } else if (seen.has(id)) {
            count += 1;
            broken.add(id);
        }
        seen.add(id);
    }

    return {
        count,
        ids: [...occurrences]
            .filter(([id]) => broken.has(id))
            .map(([id, times]) => ({ id, times })),
    };
};

const toIssue = (card: IssueCardInput): CardCore => ({
    _id: card._id,
    title: card.title,
    spentHours: card.spentTimeInHour?.actual ?? 0,
    sessionCount: new Set(card.sessionIds ?? []).size,
});

/**
 * Which live board each card sits on, through `board -> lists -> cards`. A card
 * named by no list, or only by an orphan list, has no entry.
 */
export const liveBoardsByCard = (
    boards: readonly IssueBoardInput[],
    lists: readonly IssueListInput[]
): Map<string, Set<string>> => {
    const boardOfList = new Map<string, string>();
    for (const board of boards) {
        for (const listId of board.lists ?? []) {
            if (!boardOfList.has(listId)) {
                boardOfList.set(listId, board._id);
            }
        }
    }
    const byCard = new Map<string, Set<string>>();
    for (const list of lists) {
        const boardId = boardOfList.get(list._id);
        if (boardId === undefined) {
            continue;
        }
        for (const cardId of list.cards ?? []) {
            const set = byCard.get(cardId) ?? new Set<string>();
            set.add(boardId);
            byCard.set(cardId, set);
        }
    }
    return byCard;
};

/** Every live board whose list holds one of `cardIds`. */
export const boardsOfCards = (
    cardIds: Iterable<string>,
    liveBoardsOfCard: Map<string, Set<string>>
): Set<string> => {
    const boards = new Set<string>();
    for (const cardId of cardIds) {
        for (const boardId of liveBoardsOfCard.get(cardId) ?? []) {
            boards.add(boardId);
        }
    }
    return boards;
};

/**
 * The issue rules shared by the data check and the import report.
 *
 * Both surfaces must show the same categories and the same numbers: the report
 * says what an import left behind and the check is what the user sees after
 * pressing "Check & Repair Data". Keeping the rules in one place is what stops
 * the two from drifting apart.
 */
export function analyzeDataIssues<S extends IssueSessionInput>(
    input: DataIssuesInput<S>
): DataIssuesReport<S> {
    const { boards, lists, cards, moves, sessions } = input;

    const referencedLists = new Set<string>();
    for (const board of boards) {
        for (const listId of board.lists ?? []) {
            referencedLists.add(listId);
        }
    }
    const orphanLists = lists.filter((list) => !referencedLists.has(list._id));
    const orphanListIds = new Set(orphanLists.map((list) => list._id));
    const liveLists = lists.filter((list) => !orphanListIds.has(list._id));

    // Only lists a board still owns count as references. A card named by an
    // orphan list already lost its home; treating that list as alive would make
    // the card look fine and leave it behind after the list is removed.
    const liveCardIds = new Set<string>();
    for (const list of liveLists) {
        for (const cardId of list.cards ?? []) {
            liveCardIds.add(cardId);
        }
    }

    const orphanListOf = new Map<string, { _id: string; title: string }>();
    for (const list of orphanLists) {
        for (const cardId of list.cards ?? []) {
            if (!orphanListOf.has(cardId)) {
                orphanListOf.set(cardId, { _id: list._id, title: list.title });
            }
        }
    }

    const detachedCards: DetachedCardIssue[] = [];
    const orphanCards: CardIssue[] = [];
    for (const card of cards) {
        if (liveCardIds.has(card._id)) {
            continue;
        }
        const list = orphanListOf.get(card._id);
        if (list === undefined) {
            orphanCards.push(toIssue(card));
        } else {
            detachedCards.push({ ...toIssue(card), listTitle: list.title, listId: list._id });
        }
    }

    const cardIds = new Set(cards.map((card) => card._id));
    const listIds = new Set(lists.map((list) => list._id));
    const deadMoves = moves.filter(
        (move) =>
            !cardIds.has(move.cardId) ||
            !listIds.has(move.fromListId) ||
            !listIds.has(move.toListId)
    );

    const sessionIds = new Set(sessions.map((session) => session._id));
    const dangling: DanglingRefIssue[] = [];
    for (const board of boards) {
        const invalid = collectInvalid(board.lists, (id) => listIds.has(id));
        if (invalid.count > 0) {
            dangling.push({
                kind: 'boardLists',
                ownerId: board._id,
                ownerTitle: board.name,
                count: invalid.count,
                ids: invalid.ids,
            });
        }
    }
    // Orphan lists are left out: they are either deleted as a whole or never
    // rendered, so repairing their arrays would be work nobody sees.
    for (const list of liveLists) {
        const invalid = collectInvalid(list.cards, (id) => cardIds.has(id));
        if (invalid.count > 0) {
            dangling.push({
                kind: 'listCards',
                ownerId: list._id,
                ownerTitle: list.title,
                count: invalid.count,
                ids: invalid.ids,
            });
        }
    }
    for (const card of cards) {
        if (!liveCardIds.has(card._id)) {
            continue;
        }
        const invalid = collectInvalid(card.sessionIds, (id) => sessionIds.has(id));
        if (invalid.count > 0) {
            dangling.push({
                kind: 'cardSessions',
                ownerId: card._id,
                ownerTitle: card.title,
                count: invalid.count,
                ids: invalid.ids,
            });
        }
    }

    // Sessions whose `boardId` is missing or names a dead board. The card tree
    // is the only thing that can say where they belong: a card in a live list
    // points at its board, and every candidate must agree on one board.
    const boardIds = new Set(boards.map((board) => board._id));
    const boardNameById = new Map(boards.map((board) => [board._id, board.name]));
    const liveBoardsOfCardMap = liveBoardsByCard(boards, liveLists);
    const invalidBoardIds = new Set<string>();
    for (const session of sessions) {
        if (!session.boardId || !boardIds.has(session.boardId)) {
            invalidBoardIds.add(session._id);
        }
    }
    const cardsBySession = new Map<string, Map<string, IssueCardInput>>();
    if (invalidBoardIds.size > 0) {
        for (const card of cards) {
            for (const sessionId of card.sessionIds ?? []) {
                if (!invalidBoardIds.has(sessionId)) {
                    continue;
                }
                const owners = cardsBySession.get(sessionId) ?? new Map();
                owners.set(card._id, card);
                cardsBySession.set(sessionId, owners);
            }
        }
    }
    const fixable: FixableInvalidBoardSession[] = [];
    const blocked: BlockedInvalidBoardSession[] = [];
    for (const session of sessions) {
        if (!invalidBoardIds.has(session._id)) {
            continue;
        }
        const owners = cardsBySession.get(session._id);
        if (owners === undefined || owners.size === 0) {
            // A pomodoro without a card is the boardless list's business.
            continue;
        }
        const owningCards = [...owners.values()];
        const candidates = boardsOfCards(owners.keys(), liveBoardsOfCardMap);
        const startTime = session.startTime ?? 0;
        if (candidates.size === 1) {
            const boardId = [...candidates][0];
            fixable.push({
                _id: session._id,
                startTime,
                boardId,
                boardName: boardNameById.get(boardId) ?? boardId,
            });
            continue;
        }
        const reason: BlockedInvalidBoardSession['reason'] =
            candidates.size > 1
                ? 'ambiguous'
                : owningCards.some((card) => orphanListOf.has(card._id))
                  ? 'detached'
                  : 'orphan';
        blocked.push({
            _id: session._id,
            startTime,
            cards: owningCards
                .map((card) => ({ _id: card._id, title: card.title }))
                .sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0)),
            reason,
        });
    }

    const assignedSessions = new Set<string>();
    for (const card of cards) {
        for (const sessionId of card.sessionIds ?? []) {
            assignedSessions.add(sessionId);
        }
    }
    const boardless: S[] = [];
    const unassigned: S[] = [];
    for (const session of sessions) {
        const assigned = assignedSessions.has(session._id);
        const hasBoard = !!session.boardId && boardIds.has(session.boardId);
        if (!hasBoard) {
            if (!assigned) {
                boardless.push(session);
            }
        } else if (!assigned) {
            unassigned.push(session);
        }
    }

    return {
        detachedCards,
        orphanCards,
        orphanLists: orphanLists.map((list) => ({ _id: list._id, title: list.title })),
        deadMoves,
        dangling,
        invalidBoardSessions: { fixable, blocked },
        boardless,
        unassigned,
    };
}
