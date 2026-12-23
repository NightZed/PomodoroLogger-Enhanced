import type { Card, KanbanBoard, MoveInfo } from '../../renderer/components/Kanban/type';
import type { PomodoroRecord } from '../../renderer/monitor/type';
import type { SourceData } from '../dataMerger/dataMerger';
import { MAX_RECORDED_ISSUES } from './validate';

/**
 * What an import left behind, counted on the merged data.
 *
 * Import never deletes or repairs anything (see
 * `docs/architecture/diagnostics.md`): a card no list names, a move whose
 * endpoint is gone and a card naming a dead session all reach the database
 * unchanged. This module reports them; the data check cleans them up. Counting
 * here, on the merge result, is what makes the numbers agree with what the
 * check will find a minute later.
 */
export interface ImportSummaryCounts {
    /** Cards no live list names, including those an orphan list still names. */
    cardsOutsideLists: number;
    deadMoves: number;
    danglingSessions: number;
    /** Sessions without a card whose `boardId` is missing or names a dead board. */
    projectless: number;
    /** Sessions without a card whose `boardId` names a live board. */
    unassigned: number;
    /** Sessions a card still counts, but whose `boardId` is missing or dead. */
    invalidProject: number;
    /** Cards the merge put back into a list based on a move record. */
    rehomed: number;
}

export interface UnassignedBoardCount {
    boardId: string;
    boardName: string;
    count: number;
}

export interface ImportSummary {
    counts: ImportSummaryCounts;
    /** Unassigned sessions grouped by their live board, as shown in the dialog. */
    unassignedBoards: UnassignedBoardCount[];
}

/** One block of `data.log`: a heading plus 4-space-indented detail lines. */
export interface ImportLogGroup {
    title: string;
    lines: string[];
    /** Entries beyond the 500-line cap, written as `N more not shown`. */
    more: number;
}

/** Lets the main process format times with the logger's local-offset format. */
export type FormatImportTime = (time: number) => string;

interface CardOutsideList {
    card: Card;
    state: 'orphan' | 'detached';
    listTitle?: string;
}

interface DanglingSession {
    card: Card;
    sessionId: string;
}

interface ImportDetails {
    cardsOutsideLists: CardOutsideList[];
    deadMoves: MoveInfo[];
    danglingSessions: DanglingSession[];
    projectless: PomodoroRecord[];
    unassigned: PomodoroRecord[];
    invalidProject: PomodoroRecord[];
}

const listIdsOf = (boards: KanbanBoard[]): Set<string> => {
    const referenced = new Set<string>();
    for (const board of boards) {
        for (const listId of board.lists ?? []) {
            referenced.add(listId);
        }
    }
    return referenced;
};

/**
 * The same rules the data check uses:
 * - "live list" means some board names it; a card only an orphan list names is
 *   already outside the visible board tree, so it counts as outside a list.
 * - a dangling session is only reported for cards that are inside a live list;
 *   the same dead id on an orphan card is handled when that card is restored
 *   or deleted.
 */
const collect = (merged: SourceData): ImportDetails => {
    const cards = Object.values(merged.cards ?? {});
    const lists = Object.values(merged.lists ?? {});
    const boards = Object.values(merged.boards ?? {});
    const records = merged.records ?? [];
    const moves = merged.move ?? [];

    const referencedListIds = listIdsOf(boards);
    const liveLists = lists.filter((list) => referencedListIds.has(list._id));
    const orphanLists = lists.filter((list) => !referencedListIds.has(list._id));

    const liveCardIds = new Set<string>();
    for (const list of liveLists) {
        for (const cardId of list.cards ?? []) {
            liveCardIds.add(cardId);
        }
    }

    const orphanListOf = new Map<string, string>();
    for (const list of orphanLists) {
        for (const cardId of list.cards ?? []) {
            if (!orphanListOf.has(cardId)) {
                orphanListOf.set(cardId, list.title);
            }
        }
    }

    const cardsOutsideLists: CardOutsideList[] = cards
        .filter((card) => !liveCardIds.has(card._id))
        .map((card) => {
            const listTitle = orphanListOf.get(card._id);
            return listTitle === undefined
                ? { card, state: 'orphan' as const }
                : { card, state: 'detached' as const, listTitle };
        });

    const cardIds = new Set(cards.map((card) => card._id));
    const listIds = new Set(lists.map((list) => list._id));
    const deadMoves = moves.filter(
        (move) =>
            !cardIds.has(move.cardId) ||
            !listIds.has(move.fromListId) ||
            !listIds.has(move.toListId)
    );

    const recordIds = new Set(records.map((record) => record._id));
    const danglingSessions: DanglingSession[] = [];
    for (const card of cards) {
        if (!liveCardIds.has(card._id)) {
            continue;
        }
        for (const sessionId of card.sessionIds ?? []) {
            if (!recordIds.has(sessionId)) {
                danglingSessions.push({ card, sessionId });
            }
        }
    }

    // Same test as `aggPomodoro`: an empty `boardId` is falsy and lands in the
    // sentinel bucket; a board id that exists but has no name is not Unknown.
    const projectless: PomodoroRecord[] = [];
    const unassigned: PomodoroRecord[] = [];
    const invalidProject: PomodoroRecord[] = [];
    const assignedSessions = new Set<string>();
    for (const card of cards) {
        for (const sessionId of card.sessionIds ?? []) {
            assignedSessions.add(sessionId);
        }
    }
    for (const record of records) {
        const assigned = assignedSessions.has(record._id);
        if (!record.boardId || merged.boards?.[record.boardId] === undefined) {
            if (assigned) {
                invalidProject.push(record);
            } else {
                projectless.push(record);
            }
        } else if (!assigned) {
            unassigned.push(record);
        }
    }

    return {
        cardsOutsideLists,
        deadMoves,
        danglingSessions,
        projectless,
        unassigned,
        invalidProject,
    };
};

export function analyzeImport(
    merged: SourceData,
    rehomed: { cardId: string; listId: string }[]
): ImportSummary {
    const details = collect(merged);
    const byBoard = new Map<string, number>();
    for (const record of details.unassigned) {
        if (record.boardId) {
            byBoard.set(record.boardId, (byBoard.get(record.boardId) ?? 0) + 1);
        }
    }
    const boardNameCollator = new Intl.Collator('zh-Hans-CN');
    const unassignedBoards = Array.from(byBoard.entries())
        .map(([boardId, count]) => ({
            boardId,
            boardName: merged.boards?.[boardId]?.name ?? boardId,
            count,
        }))
        .sort((a, b) => {
            const byName = boardNameCollator.compare(a.boardName, b.boardName);
            if (byName !== 0) {
                return byName;
            }
            return a.boardId < b.boardId ? -1 : a.boardId > b.boardId ? 1 : 0;
        });
    return {
        counts: {
            cardsOutsideLists: details.cardsOutsideLists.length,
            deadMoves: details.deadMoves.length,
            danglingSessions: details.danglingSessions.length,
            projectless: details.projectless.length,
            unassigned: details.unassigned.length,
            invalidProject: details.invalidProject.length,
            rehomed: rehomed.length,
        },
        unassignedBoards,
    };
}

const hours = (value: number | undefined): string => `${(value ?? 0).toFixed(2)}h`;
const titleOf = (card: Card | undefined): string => `title=${JSON.stringify(card?.title ?? '')}`;
const appCount = (record: PomodoroRecord): number => Object.keys(record.apps ?? {}).length;

const cap = <T>(items: T[]): { shown: T[]; more: number } => ({
    shown: items.slice(0, MAX_RECORDED_ISSUES),
    more: Math.max(0, items.length - MAX_RECORDED_ISSUES),
});

const heading = (label: string, field: string, total: number, shown: number): string =>
    total > shown
        ? `${label} (${field}=${total}, showing ${shown})`
        : `${label} (${field}=${total})`;

const sessionLine = (record: PomodoroRecord, formatTime: FormatImportTime): string =>
    `session=${record._id}` +
    (record.boardId ? ` board=${record.boardId}` : '') +
    ` start=${formatTime(record.startTime)} ` +
    `spent=${hours(record.spentTimeInHour)} apps=${appCount(record)}`;

const pushSessionGroup = (
    groups: ImportLogGroup[],
    label: string,
    field: string,
    records: PomodoroRecord[],
    formatTime: FormatImportTime
): void => {
    if (records.length === 0) {
        return;
    }
    const capped = cap(records);
    groups.push({
        title: heading(label, field, records.length, capped.shown.length),
        lines: capped.shown.map((record) => sessionLine(record, formatTime)),
        more: capped.more,
    });
};

/**
 * The detail blocks written to `data.log` after a merge.
 *
 * Every line carries only fields that exist: a dangling session has no row
 * left, so it has no start time or duration to print -- only the card it was
 * credited to and the id that no longer resolves.
 */
export function buildImportLogGroups(
    merged: SourceData,
    rehomed: { cardId: string; listId: string }[],
    formatTime: FormatImportTime
): ImportLogGroup[] {
    const details = collect(merged);
    const groups: ImportLogGroup[] = [];

    const outside = cap(details.cardsOutsideLists);
    if (details.cardsOutsideLists.length > 0) {
        groups.push({
            title: heading(
                'cards outside every live list',
                'cardsOutsideLists',
                details.cardsOutsideLists.length,
                outside.shown.length
            ),
            lines: outside.shown.map(({ card, state, listTitle }) => {
                const sessions = new Set(card.sessionIds ?? []).size;
                return (
                    `card=${card._id} ${titleOf(card)} ` +
                    `spent=${hours(card.spentTimeInHour?.actual)} sessions=${sessions} ` +
                    `state=${state}` +
                    (listTitle === undefined ? '' : ` list=${JSON.stringify(listTitle)}`)
                );
            }),
            more: outside.more,
        });
    }

    const moves = cap(details.deadMoves);
    if (details.deadMoves.length > 0) {
        groups.push({
            title: heading(
                'move records naming missing cards or lists',
                'deadMoves',
                details.deadMoves.length,
                moves.shown.length
            ),
            lines: moves.shown.map((move) => {
                const card = merged.cards?.[move.cardId];
                return (
                    `card=${move.cardId}` +
                    (card === undefined ? '' : ` ${titleOf(card)}`) +
                    ` from=${move.fromListId} to=${move.toListId} time=${formatTime(move.time)}`
                );
            }),
            more: moves.more,
        });
    }

    const dangling = cap(details.danglingSessions);
    if (details.danglingSessions.length > 0) {
        groups.push({
            title: heading(
                'cards naming pomodoros that do not exist',
                'danglingSessions',
                details.danglingSessions.length,
                dangling.shown.length
            ),
            lines: dangling.shown.map(
                ({ card, sessionId }) => `card=${card._id} ${titleOf(card)} session=${sessionId}`
            ),
            more: dangling.more,
        });
    }

    pushSessionGroup(
        groups,
        'pomodoros without a card or a valid project',
        'projectless',
        details.projectless,
        formatTime
    );
    pushSessionGroup(
        groups,
        'pomodoros on a valid board but not on any card',
        'unassigned',
        details.unassigned,
        formatTime
    );
    pushSessionGroup(
        groups,
        'pomodoros on a card whose project is missing or deleted',
        'invalidProject',
        details.invalidProject,
        formatTime
    );

    const rehomedGroup = cap(rehomed);
    if (rehomed.length > 0) {
        groups.push({
            title: heading(
                'cards put back into a list by move records',
                'rehomed',
                rehomed.length,
                rehomedGroup.shown.length
            ),
            lines: rehomedGroup.shown.map(({ cardId, listId }) => {
                const card = merged.cards?.[cardId];
                return `card=${cardId} ${titleOf(card)} list=${listId} by=move`;
            }),
            more: rehomedGroup.more,
        });
    }

    return groups;
}
