import { analyzeDataIssues } from '../dataIssues';
import type { PomodoroRecord } from '../../renderer/monitor/type';
import type { SourceData } from '../dataMerger/dataMerger';
import { classifyAppHours, sumAppHours } from '../sessionHours';
import {
    buildAppHoursLogGroups,
    buildIssueLogGroups,
    countAppHoursStates,
    countDanglingEntries,
    logSessionLine,
    logTitle,
    pushLogGroup,
    type AppHoursLogEntry,
    type IssueLogContext,
    type LogGroup,
} from '../dataLog';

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
    /** Sessions whose app breakdown adds up to more than their total. */
    appHoursOver: number;
    /** Sessions whose app breakdown adds up to less than their total. */
    appHoursUnder: number;
    /** Sessions with no app breakdown at all. */
    appHoursMissing: number;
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
export type ImportLogGroup = LogGroup;

/** Lets the main process format times with the logger's local-offset format. */
export type FormatImportTime = (time: number) => string;

interface ImportDetails {
    issues: ReturnType<typeof analyzeDataIssues<PomodoroRecord>>;
    appHours: AppHoursLogEntry[];
}

const collectAppHours = (records: readonly PomodoroRecord[]): AppHoursLogEntry[] => {
    const issues: AppHoursLogEntry[] = [];
    for (const record of records) {
        const sessionHours = record.spentTimeInHour ?? 0;
        const appHours = sumAppHours(record.apps);
        const state = classifyAppHours(sessionHours, appHours);
        if (state === 'ok') {
            continue;
        }
        issues.push({
            sessionId: record._id,
            startTime: record.startTime ?? 0,
            sessionHours,
            appHours,
            deltaSeconds:
                state === 'missing' ? sessionHours * 3600 : (appHours - sessionHours) * 3600,
            state,
        });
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
    const appHoursCounts = countAppHoursStates(appHours);
    return {
        counts: {
            detachedCards: issues.detachedCards.length,
            orphanCards: issues.orphanCards.length,
            orphanLists: issues.orphanLists.length,
            deadMoves: issues.deadMoves.length,
            danglingBoardLists: countDanglingEntries(issues.dangling, 'boardLists'),
            danglingListCards: countDanglingEntries(issues.dangling, 'listCards'),
            danglingCardSessions: countDanglingEntries(issues.dangling, 'cardSessions'),
            boardless: issues.boardless.length,
            unassigned: issues.unassigned.length,
            invalidBoardFixable: issues.invalidBoardSessions.fixable.length,
            invalidBoardBlocked: issues.invalidBoardSessions.blocked.length,
            appHoursOver: appHoursCounts.over,
            appHoursUnder: appHoursCounts.under,
            appHoursMissing: appHoursCounts.missing,
            rehomed: rehomed.length,
        },
        unassignedBoards,
    };
}

/**
 * The detail blocks written to `data.log` after an import.
 *
 * Composed from the same shared builders as the data-check scan log (issue
 * groups) and the calibration scan log (app-hour groups), plus the groups only
 * an import can produce: unassigned/boardless pomodoros and rehomed cards.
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
    const ctx: IssueLogContext = {
        formatTime,
        cardTitleById: (cardId) => merged.cards?.[cardId]?.title,
        sessionById: (sessionId) => {
            const record = recordById.get(sessionId);
            if (record === undefined) {
                return undefined;
            }
            return {
                boardId: record.boardId,
                startTime: record.startTime,
                spentTimeInHour: record.spentTimeInHour,
                appCount: Object.keys(record.apps ?? {}).length,
            };
        },
    };

    groups.push(...buildIssueLogGroups(issues, ctx));

    pushLogGroup(
        groups,
        'pomodoros without a card or a valid board',
        'boardless',
        issues.boardless,
        (record) => logSessionLine(record._id, record.startTime ?? 0, ctx)
    );
    pushLogGroup(
        groups,
        'pomodoros on a valid board but not on any card',
        'unassigned',
        issues.unassigned,
        (record) => logSessionLine(record._id, record.startTime ?? 0, ctx)
    );

    groups.push(...buildAppHoursLogGroups(appHours, formatTime));

    pushLogGroup(
        groups,
        'cards put back into a list by move records',
        'rehomed',
        rehomed,
        ({ cardId, listId }) => {
            const card = merged.cards?.[cardId];
            return `card=${cardId} ${logTitle(card?.title)} list=${listId} by=move`;
        }
    );

    return groups;
}
