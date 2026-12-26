import { DBs, loadDBs, runInTransaction } from './index';
import type { SqliteRepository } from './repository';
import { scanSessionHours } from './sessionHours';
import { roundHours } from '../../shared/hours';
import type { Card, KanbanBoard, List, MoveInfo } from '../../renderer/components/Kanban/type';
import type {
    BlockedInvalidBoardSession,
    CardIssue,
    DanglingRefId,
    DanglingRefIssue,
    DataIssuesReport,
    DataRepairPayload,
    DataRepairResult,
    FixableInvalidBoardSession,
    InvalidBoardSessionsReport,
} from '../../shared/dataRepair';

const loadRepos = async () => {
    await loadDBs(['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB']);
    return {
        cards: DBs.cardsDB as unknown as SqliteRepository,
        lists: DBs.listsDB as unknown as SqliteRepository,
        boards: DBs.kanbanDB as unknown as SqliteRepository,
        moves: DBs.moveDB as unknown as SqliteRepository,
        sessions: DBs.sessionDB as unknown as SqliteRepository,
    };
};

/**
 * The scan reads a projection, not the full rows: a card's content, labels and
 * timestamps never reach the report, and every session's per-app breakdown is
 * several kilobytes. Parsing all of that blocked the main process for about a
 * second per 20k sessions, which is long enough that the window stopped
 * repainting before the spinner appeared.
 */
type CardRow = Pick<Card, '_id' | 'title' | 'sessionIds'> & {
    spentTimeInHour?: { estimated?: number; actual?: number };
};
type ListRow = Pick<List, '_id' | 'title' | 'cards'>;
type BoardRow = Pick<KanbanBoard, '_id' | 'name' | 'lists'>;
type MoveRefs = Pick<MoveInfo, 'cardId' | 'fromListId' | 'toListId'>;
type SessionBoardRow = {
    _id: string;
    boardId?: string | null;
    startTime?: number;
};

const toIssue = (card: CardRow): CardIssue => ({
    _id: card._id,
    title: card.title,
    spentHours: card.spentTimeInHour?.actual ?? 0,
    sessionCount: new Set(card.sessionIds ?? []).size,
});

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

const byHoursThenTitle = (a: CardIssue, b: CardIssue): number =>
    b.spentHours - a.spentHours || a.title.localeCompare(b.title);

/**
 * Which live board each card sits on, through `board -> lists -> cards`. A card
 * named by no list, or only by an orphan list, has no entry.
 */
const liveBoardsByCard = (
    boards: { _id: string; lists?: string[] }[],
    lists: { _id: string; cards?: string[] }[]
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
const boardsOfCards = (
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
 * Everything the "Check & Repair Data" dialog shows.
 *
 * The two card groups are kept apart on purpose: a card still named by an
 * orphan list came from the old "delete the board row only" behaviour (the user
 * meant to delete it), while a card no list names at all came from a crash in
 * the middle of a cross-list drag or from a hand-edited import (the user may
 * still want it). Their default selection differs, so the data has to say which
 * group each card belongs to.
 *
 * Move rows are counted against the rows that exist now. Deleting a card also
 * makes its move rows dead, and those show up on the next check rather than
 * inflating this one.
 */
export async function scanDataIssues(): Promise<DataIssuesReport> {
    const repos = await loadRepos();
    const cards = repos.cards.findFieldsSync<CardRow>({}, [
        'title',
        'sessionIds',
        'spentTimeInHour.actual',
    ]);
    const lists = repos.lists.findFieldsSync<ListRow>({}, ['title', 'cards']);
    const boards = repos.boards.findFieldsSync<BoardRow>({}, ['name', 'lists']);
    const moves = repos.moves.findFieldsSync<MoveRefs>({}, ['cardId', 'fromListId', 'toListId']);
    // The scan only needs to know which sessions exist. Reading the rows would
    // parse every app/title breakdown in the history to build one id set.
    const sessionIds = new Set(repos.sessions.idsSync());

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

    const detachedCards: CardIssue[] = [];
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
    detachedCards.sort(byHoursThenTitle);
    orphanCards.sort(byHoursThenTitle);

    const cardById = new Set(cards.map((card) => card._id));
    const listById = new Set(lists.map((list) => list._id));

    const deadMoves = moves.filter(
        (move) =>
            !cardById.has(move.cardId) ||
            !listById.has(move.fromListId) ||
            !listById.has(move.toListId)
    );

    const dangling: DanglingRefIssue[] = [];
    for (const board of boards) {
        const invalid = collectInvalid(board.lists, (id) => listById.has(id));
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
        const invalid = collectInvalid(list.cards, (id) => cardById.has(id));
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

    // The calibration is a second, cheaper sweep (paged json_each, a few
    // hundred rows at a time). It is folded in here so the dialog can point at
    // it without a second click.
    const hours = await scanSessionHours();

    // Sessions whose `boardId` is missing or names a dead board. The card tree
    // is the only thing that can say where they belong: a card in a live list
    // points at its board, and every candidate must agree on one board.
    const boardIds = new Set(boards.map((board) => board._id));
    const boardNameById = new Map(boards.map((board) => [board._id, board.name]));
    const liveBoardsOfCard = liveBoardsByCard(boards, liveLists);
    const sessionRows = repos.sessions.findFieldsSync<SessionBoardRow>({}, [
        'boardId',
        'startTime',
    ]);
    const invalidBoardIds = new Set<string>();
    for (const row of sessionRows) {
        if (!row.boardId || !boardIds.has(row.boardId)) {
            invalidBoardIds.add(row._id);
        }
    }
    const cardsBySession = new Map<string, Map<string, CardRow>>();
    if (invalidBoardIds.size > 0) {
        for (const card of cards) {
            for (const sessionId of card.sessionIds ?? []) {
                if (!invalidBoardIds.has(sessionId)) {
                    continue;
                }
                const owners = cardsBySession.get(sessionId) ?? new Map<string, CardRow>();
                owners.set(card._id, card);
                cardsBySession.set(sessionId, owners);
            }
        }
    }
    const fixable: FixableInvalidBoardSession[] = [];
    const blocked: BlockedInvalidBoardSession[] = [];
    for (const row of sessionRows) {
        if (!invalidBoardIds.has(row._id)) {
            continue;
        }
        const owners = cardsBySession.get(row._id);
        if (owners === undefined || owners.size === 0) {
            // A pomodoro without a card is the boardless list's business.
            continue;
        }
        const owningCards = [...owners.values()];
        const candidates = boardsOfCards(owners.keys(), liveBoardsOfCard);
        const startTime = row.startTime ?? 0;
        if (candidates.size === 1) {
            const boardId = [...candidates][0];
            fixable.push({
                _id: row._id,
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
            _id: row._id,
            startTime,
            cards: owningCards
                .map((card) => ({ _id: card._id, title: card.title }))
                .sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0)),
            reason,
        });
    }
    const byStart = (
        a: { _id: string; startTime: number },
        b: { _id: string; startTime: number }
    ): number => a.startTime - b.startTime || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);
    fixable.sort(byStart);
    blocked.sort(byStart);
    const invalidBoardSessions: InvalidBoardSessionsReport = { fixable, blocked };

    return {
        detachedCards,
        orphanCards,
        lists: orphanLists.map((list) => ({ _id: list._id, title: list.title })),
        moves: {
            total: deadMoves.length,
            cardCount: new Set(deadMoves.map((move) => move.cardId)).size,
        },
        dangling,
        appHours: { over: hours.over.total, under: hours.under.total },
        invalidBoardSessions,
    };
}

/**
 * Applies the dialog's selection in one transaction.
 *
 * Deleting a card also takes it out of every list that still names it. Board
 * totals are untouched: they count sessions, so a removed card only turns its
 * sessions into "unassigned". Lists and boards are rewritten with final arrays,
 * so dropping dead references and deleting a card cannot produce a half-updated
 * row.
 */
export async function repairData(payload: DataRepairPayload): Promise<DataRepairResult> {
    const repos = await loadRepos();
    const lists = repos.lists.findSync<List>();
    const boards = repos.boards.findSync<KanbanBoard>();
    // Only the ids matter here; the rows themselves are never rewritten.
    const sessionIds = new Set(repos.sessions.idsSync());
    const allCardIds = repos.cards.idsSync();

    const cardById = new Set(allCardIds);
    const listById = new Set(lists.map((list) => list._id));

    // Ids that vanished between the scan and the confirmation are ignored: the
    // user asked for a repair, not for an error about a row they cannot see.
    const cardIds = new Set(payload.cardIds.filter((id) => cardById.has(id)));
    const listIds = new Set(payload.listIds.filter((id) => listById.has(id)));
    const listRefIds = new Set(payload.listCardRefIds);
    const boardRefIds = new Set(payload.boardListRefIds);
    const cardRefIds = new Set(payload.cardSessionRefIds);

    // Only the cards whose `sessionIds` are being repaired need their full row
    // (the renderer replaces them wholesale). Reading every card would parse
    // each card body for a repair that may touch a handful of them.
    const repairedCardIds = Array.from(cardRefIds).filter(
        (id) => cardById.has(id) && !cardIds.has(id)
    );
    const cards =
        repairedCardIds.length === 0
            ? []
            : repos.cards.findSync<Card>({ _id: { $in: repairedCardIds } });

    let repairedRefs = 0;

    const updatedLists: { [id: string]: List } = {};
    for (const list of lists) {
        const fixRefs = listRefIds.has(list._id);
        const next: string[] = [];
        const seen = new Set<string>();
        let changed = false;

        for (const cardId of list.cards ?? []) {
            if (cardIds.has(cardId)) {
                // The card is going away; leaving its id here would create a
                // dangling reference the very check it came from reported.
                changed = true;
                continue;
            }
            if (fixRefs && (!cardById.has(cardId) || seen.has(cardId))) {
                changed = true;
                repairedRefs += 1;
                continue;
            }
            seen.add(cardId);
            next.push(cardId);
        }

        if (changed) {
            updatedLists[list._id] = { ...list, cards: next };
        }
    }

    const updatedBoardsDraft = new Map<string, KanbanBoard>();
    const draftBoard = (id: string): KanbanBoard | undefined => {
        const existing = updatedBoardsDraft.get(id);
        if (existing !== undefined) {
            return existing;
        }
        const source = boards.find((board) => board._id === id);
        if (source === undefined) {
            return undefined;
        }
        const draft: KanbanBoard = {
            ...source,
            lists: [...(source.lists ?? [])],
            relatedSessions: [...(source.relatedSessions ?? [])],
        };
        updatedBoardsDraft.set(id, draft);
        return draft;
    };
    for (const board of boards) {
        const fixRefs = boardRefIds.has(board._id);
        const next: string[] = [];
        const seen = new Set<string>();
        let changed = false;

        for (const listId of board.lists ?? []) {
            if (listIds.has(listId)) {
                changed = true;
                continue;
            }
            if (fixRefs && (!listById.has(listId) || seen.has(listId))) {
                changed = true;
                repairedRefs += 1;
                continue;
            }
            seen.add(listId);
            next.push(listId);
        }

        if (changed) {
            const draft = draftBoard(board._id);
            if (draft !== undefined) {
                draft.lists = next;
            }
        }
    }

    const updatedCards: { [id: string]: Card } = {};
    for (const card of cards) {
        const next: string[] = [];
        const seen = new Set<string>();
        let changed = false;

        for (const sessionId of card.sessionIds ?? []) {
            if (!sessionIds.has(sessionId) || seen.has(sessionId)) {
                changed = true;
                repairedRefs += 1;
                continue;
            }
            seen.add(sessionId);
            next.push(sessionId);
        }

        if (changed) {
            updatedCards[card._id] = { ...card, sessionIds: next };
        }
    }

    // Invalid-board pomodoros: align the chosen ones to the board of the card
    // that names them. The same uniqueness test as the scan runs again here,
    // so a stale dialog can never write a board the card tree no longer
    // supports.
    const requestedBoardSessionIds = new Set(payload.boardSessionIds ?? []);
    const boardSessionUpdates: { _id: string; boardId: string }[] = [];
    if (requestedBoardSessionIds.size > 0) {
        const boardIds = new Set(boards.map((board) => board._id));
        // Cards and lists removed in this same call must not place a pomodoro:
        // the board has to still own its card after the transaction.
        const liveBoardsOfCard = liveBoardsByCard(
            boards,
            lists.filter((list) => !listIds.has(list._id))
        );
        const cardsBySession = new Map<string, Set<string>>();
        const cardRefs = repos.cards.findFieldsSync<{ _id: string; sessionIds?: string[] }>({}, [
            'sessionIds',
        ]);
        for (const card of cardRefs) {
            if (cardIds.has(card._id)) {
                continue;
            }
            for (const sessionId of card.sessionIds ?? []) {
                if (!requestedBoardSessionIds.has(sessionId)) {
                    continue;
                }
                const owners = cardsBySession.get(sessionId) ?? new Set<string>();
                owners.add(card._id);
                cardsBySession.set(sessionId, owners);
            }
        }
        const sessionRows = repos.sessions.findFieldsSync<{
            _id: string;
            boardId?: string | null;
            spentTimeInHour?: number;
        }>({ _id: { $in: Array.from(requestedBoardSessionIds) } }, ['boardId', 'spentTimeInHour']);
        for (const row of sessionRows) {
            if (row.boardId && boardIds.has(row.boardId)) {
                continue;
            }
            const owners = cardsBySession.get(row._id);
            if (owners === undefined || owners.size === 0) {
                continue;
            }
            const candidates = boardsOfCards(owners, liveBoardsOfCard);
            if (candidates.size !== 1) {
                continue;
            }
            const targetBoardId = [...candidates][0];
            const draft = draftBoard(targetBoardId);
            if (draft === undefined) {
                continue;
            }
            boardSessionUpdates.push({ _id: row._id, boardId: targetBoardId });
            if (!draft.relatedSessions.includes(row._id)) {
                draft.relatedSessions.push(row._id);
                draft.spentHours = roundHours((draft.spentHours ?? 0) + (row.spentTimeInHour ?? 0));
            }
        }
    }

    const updatedBoards: { [id: string]: KanbanBoard } = {};
    for (const board of updatedBoardsDraft.values()) {
        updatedBoards[board._id] = board;
    }

    // `moves` has no `_id` column, so it can only be addressed by what the rows
    // point at. The surviving sets are computed AFTER the deletions above, so a
    // move that referenced a card removed in this same call is included.
    const survivingCardIds = allCardIds.filter((id) => !cardIds.has(id));
    const survivingListIds = lists.filter((list) => !listIds.has(list._id)).map((list) => list._id);

    let removedMoves = 0;
    runInTransaction(() => {
        if (cardIds.size > 0) {
            repos.cards.removeSync({ _id: { $in: Array.from(cardIds) } }, { multi: true });
        }
        if (listIds.size > 0) {
            repos.lists.removeSync({ _id: { $in: Array.from(listIds) } }, { multi: true });
        }
        for (const list of Object.values(updatedLists)) {
            repos.lists.updateSync({ _id: list._id }, { $set: { cards: list.cards } });
        }
        for (const board of Object.values(updatedBoards)) {
            repos.boards.updateSync(
                { _id: board._id },
                {
                    $set: {
                        lists: board.lists,
                        relatedSessions: board.relatedSessions,
                        spentHours: board.spentHours,
                    },
                }
            );
        }
        for (const card of Object.values(updatedCards)) {
            repos.cards.updateSync({ _id: card._id }, { $set: { sessionIds: card.sessionIds } });
        }
        for (const update of boardSessionUpdates) {
            repos.sessions.updateSync({ _id: update._id }, { $set: { boardId: update.boardId } });
        }
        if (payload.removeOrphanMoves) {
            removedMoves = repos.moves.removeSync(
                {
                    $or: [
                        { cardId: { $nin: survivingCardIds } },
                        { fromListId: { $nin: survivingListIds } },
                        { toListId: { $nin: survivingListIds } },
                    ],
                },
                { multi: true }
            );
        }
    });

    return {
        removedCards: Array.from(cardIds),
        removedLists: Array.from(listIds),
        updatedCards,
        updatedLists,
        updatedBoards,
        removedMoves,
        repairedRefs,
        fixedBoardSessions: boardSessionUpdates.length,
    };
}
