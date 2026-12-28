import { DBs, loadDBs, runInTransaction } from './index';
import type { SqliteRepository } from './repository';
import { scanSessionHoursWithEntries } from './sessionHours';
import { roundHours } from '../../shared/hours';
import type { Card, KanbanBoard, List, MoveInfo } from '../../renderer/components/Kanban/type';
import { analyzeDataIssues, boardsOfCards, liveBoardsByCard } from '../../shared/dataIssues';
import type { AppHoursLogEntry, IssueLogSource, SessionLogMeta } from '../../shared/dataLog';
import type {
    DataIssuesReport,
    DataRepairPayload,
    DataRepairResult,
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
type MoveRefs = Pick<MoveInfo, 'cardId' | 'fromListId' | 'toListId' | 'time'>;
type SessionBoardRow = {
    _id: string;
    boardId?: string | null;
    startTime?: number;
};

const byHoursThenTitle = (
    a: { spentHours: number; title: string },
    b: { spentHours: number; title: string }
): number => b.spentHours - a.spentHours || a.title.localeCompare(b.title);

const byStart = (
    a: { _id: string; startTime: number },
    b: { _id: string; startTime: number }
): number => a.startTime - b.startTime || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

export interface DataIssuesScanLogData {
    source: IssueLogSource;
    cardTitleById: Map<string, string>;
    sessionById: Map<string, SessionLogMeta>;
    appHoursEntries: AppHoursLogEntry[];
    appHoursCounts: { over: number; under: number; missing: number };
}

export interface DataIssuesScanResult {
    report: DataIssuesReport;
    log?: DataIssuesScanLogData;
}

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
async function scanDataIssuesInternal(includeLog: boolean): Promise<DataIssuesScanResult> {
    const repos = await loadRepos();
    const cards = repos.cards.findFieldsSync<CardRow>({}, [
        'title',
        'sessionIds',
        'spentTimeInHour.actual',
    ]);
    const lists = repos.lists.findFieldsSync<ListRow>({}, ['title', 'cards']);
    const boards = repos.boards.findFieldsSync<BoardRow>({}, ['name', 'lists']);
    const moves = repos.moves.findFieldsSync<MoveRefs>({}, [
        'cardId',
        'fromListId',
        'toListId',
        'time',
    ]);
    const sessions = repos.sessions.findFieldsSync<SessionBoardRow>({}, ['boardId', 'startTime']);

    const issues = analyzeDataIssues<SessionBoardRow>({ boards, lists, cards, moves, sessions });
    issues.detachedCards.sort(byHoursThenTitle);
    issues.orphanCards.sort(byHoursThenTitle);
    issues.invalidBoardSessions.fixable.sort(byStart);
    issues.invalidBoardSessions.blocked.sort(byStart);

    // The calibration is a second, cheaper sweep (paged json_each, a few
    // hundred rows at a time). It is folded in here so the dialog can point at
    // it without a second click; the full entries are kept for the scan log.
    const hoursScan = await scanSessionHoursWithEntries();
    const hours = hoursScan.report;

    const report: DataIssuesReport = {
        detachedCards: issues.detachedCards,
        orphanCards: issues.orphanCards,
        lists: issues.orphanLists,
        moves: {
            total: issues.deadMoves.length,
            cardCount: new Set(issues.deadMoves.map((move) => move.cardId)).size,
        },
        dangling: issues.dangling,
        appHours: { over: hours.over.total, under: hours.under.total },
        invalidBoardSessions: issues.invalidBoardSessions,
    };

    if (!includeLog) {
        return { report };
    }

    const cardTitleById = new Map(cards.map((card) => [card._id, card.title]));
    const sessionById = new Map<string, SessionLogMeta>();
    const invalidBoardIds = [
        ...issues.invalidBoardSessions.fixable.map((session) => session._id),
        ...issues.invalidBoardSessions.blocked.map((session) => session._id),
    ];
    if (invalidBoardIds.length > 0) {
        const rows = repos.sessions.findFieldsSync<{
            _id: string;
            boardId?: string | null;
            startTime?: number;
            spentTimeInHour?: number;
            apps?: Record<string, unknown>;
        }>({ _id: { $in: Array.from(new Set(invalidBoardIds)) } }, [
            'boardId',
            'startTime',
            'spentTimeInHour',
            'apps',
        ]);
        for (const row of rows) {
            sessionById.set(row._id, {
                boardId: row.boardId,
                startTime: row.startTime,
                spentTimeInHour: row.spentTimeInHour,
                appCount: Object.keys(row.apps ?? {}).length,
            });
        }
    }

    return {
        report,
        log: {
            source: issues,
            cardTitleById,
            sessionById,
            appHoursEntries: hoursScan.entries,
            appHoursCounts: {
                over: hours.over.total,
                under: hours.under.total,
                missing: hours.missing.total,
            },
        },
    };
}

export async function scanDataIssues(): Promise<DataIssuesReport> {
    return (await scanDataIssuesInternal(false)).report;
}

/** The dialog report plus the shared-log inputs for the standalone data check. */
export async function scanDataIssuesWithLog(): Promise<DataIssuesScanResult> {
    return scanDataIssuesInternal(true);
}

export interface RepairRefOwnerLog {
    kind: 'boardLists' | 'listCards' | 'cardSessions';
    ownerId: string;
    count: number;
}

export interface RepairDataLogDetails {
    removedCards: { _id: string; title: string }[];
    removedLists: { _id: string; title: string }[];
    repairedRefOwners: RepairRefOwnerLog[];
    boardSessionUpdates: { _id: string; boardId: string }[];
}

export interface RepairDataWithLog {
    result: DataRepairResult;
    details: RepairDataLogDetails;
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
async function repairDataInternal(payload: DataRepairPayload): Promise<RepairDataWithLog> {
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

    const removedCardTitles =
        cardIds.size === 0
            ? new Map<string, string>()
            : new Map(
                  repos.cards
                      .findFieldsSync<{ _id: string; title?: string }>(
                          { _id: { $in: Array.from(cardIds) } },
                          ['title']
                      )
                      .map((row) => [row._id, row.title ?? ''])
              );
    const removedCards = Array.from(cardIds).map((id) => ({
        _id: id,
        title: removedCardTitles.get(id) ?? '',
    }));
    const listTitleById = new Map(lists.map((list) => [list._id, list.title ?? '']));
    const removedLists = Array.from(listIds).map((id) => ({
        _id: id,
        title: listTitleById.get(id) ?? '',
    }));
    const repairedRefOwners: RepairRefOwnerLog[] = [];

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
        let ownerRemoved = 0;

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
                ownerRemoved += 1;
                continue;
            }
            seen.add(cardId);
            next.push(cardId);
        }

        if (changed) {
            updatedLists[list._id] = { ...list, cards: next };
        }
        if (ownerRemoved > 0) {
            repairedRefOwners.push({ kind: 'listCards', ownerId: list._id, count: ownerRemoved });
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
        let ownerRemoved = 0;

        for (const listId of board.lists ?? []) {
            if (listIds.has(listId)) {
                changed = true;
                continue;
            }
            if (fixRefs && (!listById.has(listId) || seen.has(listId))) {
                changed = true;
                repairedRefs += 1;
                ownerRemoved += 1;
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
        if (ownerRemoved > 0) {
            repairedRefOwners.push({ kind: 'boardLists', ownerId: board._id, count: ownerRemoved });
        }
    }

    const updatedCards: { [id: string]: Card } = {};
    for (const card of cards) {
        const next: string[] = [];
        const seen = new Set<string>();
        let changed = false;
        let ownerRemoved = 0;

        for (const sessionId of card.sessionIds ?? []) {
            if (!sessionIds.has(sessionId) || seen.has(sessionId)) {
                changed = true;
                repairedRefs += 1;
                ownerRemoved += 1;
                continue;
            }
            seen.add(sessionId);
            next.push(sessionId);
        }

        if (changed) {
            updatedCards[card._id] = { ...card, sessionIds: next };
        }
        if (ownerRemoved > 0) {
            repairedRefOwners.push({
                kind: 'cardSessions',
                ownerId: card._id,
                count: ownerRemoved,
            });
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
        result: {
            removedCards: Array.from(cardIds),
            removedLists: Array.from(listIds),
            updatedCards,
            updatedLists,
            updatedBoards,
            removedMoves,
            repairedRefs,
            fixedBoardSessions: boardSessionUpdates.length,
        },
        details: {
            removedCards,
            removedLists,
            repairedRefOwners,
            boardSessionUpdates: boardSessionUpdates.map((update) => ({
                _id: update._id,
                boardId: update.boardId,
            })),
        },
    };
}

export async function repairData(payload: DataRepairPayload): Promise<DataRepairResult> {
    return (await repairDataInternal(payload)).result;
}

/** The repair result plus the details the repair log records. */
export async function repairDataWithLog(payload: DataRepairPayload): Promise<RepairDataWithLog> {
    return repairDataInternal(payload);
}
