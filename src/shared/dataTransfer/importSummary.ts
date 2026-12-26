import type { CardIssue, DanglingRefIssue } from '../dataRepair';
import type { DetachedCardIssue } from '../dataIssues';
import { analyzeDataIssues } from '../dataIssues';
import type { PomodoroRecord } from '../../renderer/monitor/type';
import type { SourceData } from '../dataMerger/dataMerger';
import { classifyAppHours, sumAppHours } from '../sessionHours';
import { MAX_RECORDED_ISSUES } from './validate';

/**
 * What an import left behind, counted on the merged data.
 *
 * Import never deletes or repairs anything (see
 * `docs/architecture/diagnostics.md`): a card no list names, a move whose
 * endpoint is gone and a card naming a dead session all reach the database
 * unchanged. This module reports them; the data check cleans them up. Counting
 * here, on the merge result, is what makes the numbers agree with what the
 * check will find a minute later -- both sides call `analyzeDataIssues`.
 */
export interface ImportSummaryCounts {
    /** Cards an orphan list still names (deleted boards / lists). */
    detachedCards: number;
    /** Cards no live list names at all. */
    orphanCards: number;
    /** Lists no board references. */
    orphanLists: number;
    deadMoves: number;
    /** Entries (dead ids plus duplicates) dropped from each owner array kind. */
    danglingBoardLists: number;
    danglingListCards: number;
    danglingCardSessions: number;
    /** Sessions without a card whose `boardId` is missing or names a dead board. */
    boardless: number;
    /** Sessions without a card whose `boardId` names a live board. */
    unassigned: number;
    /** Sessions a card still counts whose `boardId` is missing or dead. */
    invalidBoardFixable: number;
    invalidBoardBlocked: number;
    /** Sessions whose app-hours breakdown no longer matches their own total. */
    appHoursMismatch: number;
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

interface AppHoursIssue {
    record: PomodoroRecord;
    appHours: number;
    state: 'over' | 'under';
}

interface ImportDetails {
    issues: ReturnType<typeof analyzeDataIssues<PomodoroRecord>>;
    appHours: AppHoursIssue[];
}

const collectAppHours = (records: readonly PomodoroRecord[]): AppHoursIssue[] => {
    const issues: AppHoursIssue[] = [];
    for (const record of records) {
        const appHours = sumAppHours(record.apps);
        const state = classifyAppHours(record.spentTimeInHour, appHours);
        if (state === 'over' || state === 'under') {
            issues.push({ record, appHours, state });
        }
    }
    return issues;
};

const collect = (merged: SourceData): ImportDetails => {
    const records = merged.records ?? [];
    const issues = analyzeDataIssues<PomodoroRecord>({
        boards: Object.values(merged.boards ?? {}),
        lists: Object.values(merged.lists ?? {}),
        cards: Object.values(merged.cards ?? {}),
        moves: merged.move ?? [],
        sessions: records,
    });
    return { issues, appHours: collectAppHours(records) };
};

const danglingEntries = (
    dangling: readonly DanglingRefIssue[],
    kind: DanglingRefIssue['kind']
): number =>
    dangling
        .filter((issue) => issue.kind === kind)
        .reduce((total, issue) => total + issue.count, 0);

export function analyzeImport(
    merged: SourceData,
    rehomed: { cardId: string; listId: string }[]
): ImportSummary {
    const { issues, appHours } = collect(merged);
    const byBoard = new Map<string, number>();
    for (const record of issues.unassigned) {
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
            detachedCards: issues.detachedCards.length,
            orphanCards: issues.orphanCards.length,
            orphanLists: issues.orphanLists.length,
            deadMoves: issues.deadMoves.length,
            danglingBoardLists: danglingEntries(issues.dangling, 'boardLists'),
            danglingListCards: danglingEntries(issues.dangling, 'listCards'),
            danglingCardSessions: danglingEntries(issues.dangling, 'cardSessions'),
            boardless: issues.boardless.length,
            unassigned: issues.unassigned.length,
            invalidBoardFixable: issues.invalidBoardSessions.fixable.length,
            invalidBoardBlocked: issues.invalidBoardSessions.blocked.length,
            appHoursMismatch: appHours.length,
            rehomed: rehomed.length,
        },
        unassignedBoards,
    };
}

const hours = (value: number | undefined): string => `${(value ?? 0).toFixed(2)}h`;
const titleOf = (title: string | undefined): string => `title=${JSON.stringify(title ?? '')}`;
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

const pushGroup = <T>(
    groups: ImportLogGroup[],
    label: string,
    field: string,
    items: readonly T[],
    lineOf: (item: T) => string
): void => {
    if (items.length === 0) {
        return;
    }
    const capped = cap([...items]);
    groups.push({
        title: heading(label, field, items.length, capped.shown.length),
        lines: capped.shown.map(lineOf),
        more: capped.more,
    });
};

const cardLine = (card: CardIssue): string =>
    `card=${card._id} ${titleOf(card.title)} ` +
    `spent=${hours(card.spentHours)} sessions=${card.sessionCount}`;

const detachedCardLine = (card: DetachedCardIssue): string =>
    `${cardLine(card)} list=${card.listId} listTitle=${JSON.stringify(card.listTitle)}`;

const danglingLine = (
    issue: DanglingRefIssue,
    id: string,
    times: number,
    target: string
): string => {
    const owner =
        issue.kind === 'boardLists'
            ? `board=${issue.ownerId} name=${JSON.stringify(issue.ownerTitle)}`
            : issue.kind === 'listCards'
              ? `list=${issue.ownerId} title=${JSON.stringify(issue.ownerTitle)}`
              : `card=${issue.ownerId} title=${JSON.stringify(issue.ownerTitle)}`;
    return `${owner} ${target}=${id}${times > 1 ? ` times=${times}` : ''}`;
};

/**
 * The detail blocks written to `data.log` after an import.
 *
 * Every line carries only fields that exist: a dangling id has no row left, so
 * it has no start time or duration to print -- only the owner it was found on
 * and the id that no longer resolves.
 */
export function buildImportLogGroups(
    merged: SourceData,
    rehomed: { cardId: string; listId: string }[],
    formatTime: FormatImportTime
): ImportLogGroup[] {
    const { issues, appHours } = collect(merged);
    const groups: ImportLogGroup[] = [];
    const records = merged.records ?? [];
    const recordById = new Map(records.map((record) => [record._id, record]));

    pushGroup(
        groups,
        'cards from deleted boards or lists',
        'detachedCards',
        issues.detachedCards,
        detachedCardLine
    );
    pushGroup(groups, 'cards outside every list', 'orphanCards', issues.orphanCards, cardLine);
    pushGroup(
        groups,
        'lists not referenced by any board',
        'orphanLists',
        issues.orphanLists,
        (list) => `list=${list._id} title=${JSON.stringify(list.title)}`
    );
    pushGroup(
        groups,
        'move records naming missing cards or lists',
        'deadMoves',
        issues.deadMoves,
        (move) => {
            const card = merged.cards?.[move.cardId];
            return (
                `card=${move.cardId}` +
                (card === undefined ? '' : ` ${titleOf(card.title)}`) +
                ` from=${move.fromListId} to=${move.toListId} time=${formatTime(move.time ?? 0)}`
            );
        }
    );

    const pushDangling = (
        kind: DanglingRefIssue['kind'],
        label: string,
        field: string,
        target: string
    ): void => {
        const ownerIssues = issues.dangling.filter((issue) => issue.kind === kind);
        const entries = ownerIssues.reduce((total, issue) => total + issue.count, 0);
        if (entries === 0) {
            return;
        }
        const lines = ownerIssues.flatMap((issue) =>
            issue.ids.map((entry) => danglingLine(issue, entry.id, entry.times, target))
        );
        const capped = cap(lines);
        const title =
            lines.length > capped.shown.length
                ? `${label} (${field}=${entries}, showing ${capped.shown.length})`
                : `${label} (${field}=${entries})`;
        groups.push({ title, lines: capped.shown, more: capped.more });
    };
    pushDangling('boardLists', 'boards naming missing lists', 'danglingBoardLists', 'list');
    pushDangling('listCards', 'lists naming missing cards', 'danglingListCards', 'card');
    pushDangling(
        'cardSessions',
        'cards naming missing pomodoros',
        'danglingCardSessions',
        'session'
    );

    pushGroup(
        groups,
        'pomodoros without a card or a valid board',
        'boardless',
        issues.boardless,
        (record) => sessionLine(record, formatTime)
    );
    pushGroup(
        groups,
        'pomodoros on a valid board but not on any card',
        'unassigned',
        issues.unassigned,
        (record) => sessionLine(record, formatTime)
    );

    const sessionByIdLine = (sessionId: string, startTime: number, suffix: string): string => {
        const record = recordById.get(sessionId);
        return record === undefined
            ? `session=${sessionId} start=${formatTime(startTime)} ${suffix}`
            : `${sessionLine(record, formatTime)} ${suffix}`;
    };

    const { fixable, blocked } = issues.invalidBoardSessions;
    pushGroup(
        groups,
        'pomodoros on a card with an invalid board, fixable automatically',
        'invalidBoardFixable',
        fixable,
        (session) =>
            sessionByIdLine(
                session._id,
                session.startTime,
                `target=${session.boardId} name=${JSON.stringify(session.boardName)}`
            )
    );
    pushGroup(
        groups,
        'pomodoros on a card with an invalid board, blocked by their cards',
        'invalidBoardBlocked',
        blocked,
        (session) =>
            sessionByIdLine(
                session._id,
                session.startTime,
                `cards=${session.cards.map((card) => card._id).join(',')} reason=${session.reason}`
            )
    );

    pushGroup(
        groups,
        'pomodoros whose app hours do not match their total',
        'appHoursMismatch',
        appHours,
        (entry) =>
            `${sessionLine(entry.record, formatTime)} appHours=${hours(entry.appHours)} state=${entry.state}`
    );

    pushGroup(
        groups,
        'cards put back into a list by move records',
        'rehomed',
        rehomed,
        ({ cardId, listId }) => {
            const card = merged.cards?.[cardId];
            return `card=${cardId} ${titleOf(card?.title)} list=${listId} by=move`;
        }
    );

    return groups;
}
