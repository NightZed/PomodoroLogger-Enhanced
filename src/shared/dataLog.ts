import type { CardIssue, DanglingRefIssue } from './dataRepair';
import type { DataIssuesReport, IssueSessionInput } from './dataIssues';

/** One block of `data.log`: a heading plus 4-space-indented detail lines. */
export interface LogGroup {
    title: string;
    lines: string[];
    /** Entries beyond the 500-line cap, written as `N more not shown`. */
    more: number;
}

/** Lets the main process format times with the logger's local-offset format. */
export type FormatLogTime = (time: number) => string;

/** Per-group detail cap in `data.log`. */
export const MAX_LOG_GROUP_LINES = 500;

export const formatLogHours = (value: number | undefined): string => `${(value ?? 0).toFixed(2)}h`;

export const logTitle = (title: string | undefined): string =>
    `title=${JSON.stringify(title ?? '')}`;

export const logHeading = (label: string, field: string, total: number, shown: number): string =>
    total > shown
        ? `${label} (${field}=${total}, showing ${shown})`
        : `${label} (${field}=${total})`;

export const capLogLines = <T>(items: readonly T[]): { shown: T[]; more: number } => {
    const shown = items.slice(0, MAX_LOG_GROUP_LINES);
    return { shown, more: Math.max(0, items.length - shown.length) };
};

/** Appends one non-empty detail group, capped at 500 lines. */
export const pushLogGroup = <T>(
    groups: LogGroup[],
    label: string,
    field: string,
    items: readonly T[],
    lineOf: (item: T) => string
): void => {
    if (items.length === 0) {
        return;
    }
    const capped = capLogLines(items);
    groups.push({
        title: logHeading(label, field, items.length, capped.shown.length),
        lines: capped.shown.map(lineOf),
        more: capped.more,
    });
};

export interface SessionLogMeta {
    boardId?: string | null;
    startTime?: number;
    spentTimeInHour?: number;
    appCount?: number;
}

export interface IssueLogContext {
    formatTime: FormatLogTime;
    cardTitleById?: (cardId: string) => string | undefined;
    sessionById?: (sessionId: string) => SessionLogMeta | undefined;
}

export const logSessionLine = (
    sessionId: string,
    fallbackStartTime: number,
    ctx: IssueLogContext
): string => {
    const meta = ctx.sessionById?.(sessionId);
    if (meta === undefined) {
        return `session=${sessionId} start=${ctx.formatTime(fallbackStartTime)}`;
    }
    return (
        `session=${sessionId}` +
        (meta.boardId ? ` board=${meta.boardId}` : '') +
        ` start=${ctx.formatTime(meta.startTime ?? fallbackStartTime)} ` +
        `spent=${formatLogHours(meta.spentTimeInHour)} apps=${meta.appCount ?? 0}`
    );
};

export type IssueLogSource = Pick<
    DataIssuesReport<IssueSessionInput>,
    | 'detachedCards'
    | 'orphanCards'
    | 'orphanLists'
    | 'deadMoves'
    | 'dangling'
    | 'invalidBoardSessions'
>;

const byHoursThenTitle = (a: CardIssue, b: CardIssue): number =>
    b.spentHours - a.spentHours || a.title.localeCompare(b.title);

const byStart = (
    a: { _id: string; startTime: number },
    b: { _id: string; startTime: number }
): number => a.startTime - b.startTime || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

const cardLine = (card: CardIssue): string =>
    `card=${card._id} ${logTitle(card.title)} ` +
    `spent=${formatLogHours(card.spentHours)} sessions=${card.sessionCount}`;

const detachedCardLine = (card: CardIssue & { listTitle?: string; listId?: string }): string =>
    `${cardLine(card)} list=${card.listId ?? ''} listTitle=${JSON.stringify(card.listTitle ?? '')}`;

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
 * The issue blocks shared by the import log and the data-check scan log.
 *
 * Same labels, fields, line shapes, ordering and per-group 500-line cap on both
 * sides: an import report and a later scan can be diffed line for line.
 */
export function buildIssueLogGroups(source: IssueLogSource, ctx: IssueLogContext): LogGroup[] {
    const groups: LogGroup[] = [];
    const detached = [...source.detachedCards].sort(byHoursThenTitle);
    const orphan = [...source.orphanCards].sort(byHoursThenTitle);

    pushLogGroup(
        groups,
        'cards from deleted boards or lists',
        'detachedCards',
        detached,
        detachedCardLine
    );
    pushLogGroup(groups, 'cards outside every list', 'orphanCards', orphan, cardLine);
    pushLogGroup(
        groups,
        'lists not referenced by any board',
        'orphanLists',
        source.orphanLists,
        (list) => `list=${list._id} ${logTitle(list.title)}`
    );
    pushLogGroup(
        groups,
        'move records naming missing cards or lists',
        'deadMoves',
        source.deadMoves,
        (move) => {
            const title = ctx.cardTitleById?.(move.cardId);
            return (
                `card=${move.cardId}` +
                (title === undefined ? '' : ` ${logTitle(title)}`) +
                ` from=${move.fromListId} to=${move.toListId} ` +
                `time=${ctx.formatTime(move.time ?? 0)}`
            );
        }
    );

    const pushDangling = (
        kind: DanglingRefIssue['kind'],
        label: string,
        field: string,
        target: string
    ): void => {
        const ownerIssues = source.dangling.filter((issue) => issue.kind === kind);
        const entries = ownerIssues.reduce((total, issue) => total + issue.count, 0);
        if (entries === 0) {
            return;
        }
        const lines = ownerIssues.flatMap((issue) =>
            issue.ids.map((entry) => danglingLine(issue, entry.id, entry.times, target))
        );
        const capped = capLogLines(lines);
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

    const { fixable, blocked } = source.invalidBoardSessions;
    pushLogGroup(
        groups,
        'pomodoros on a card with an invalid board, fixable automatically',
        'invalidBoardFixable',
        [...fixable].sort(byStart),
        (session) =>
            `${logSessionLine(session._id, session.startTime, ctx)} ` +
            `target=${session.boardId} name=${JSON.stringify(session.boardName)}`
    );
    pushLogGroup(
        groups,
        'pomodoros on a card with an invalid board, blocked by their cards',
        'invalidBoardBlocked',
        [...blocked].sort(byStart),
        (session) =>
            `${logSessionLine(session._id, session.startTime, ctx)} ` +
            `cards=${session.cards.map((card) => card._id).join(',')} reason=${session.reason}`
    );

    return groups;
}

export type AppHoursLogState = 'over' | 'under' | 'missing';

export interface AppHoursLogEntry {
    sessionId: string;
    startTime: number;
    sessionHours: number;
    appHours: number;
    /** Positive in `over`, negative in `under`, unattributed hours in `missing`. */
    deltaSeconds: number;
    state: AppHoursLogState;
}

export const APP_HOURS_LOG_FIELDS: Record<AppHoursLogState, string> = {
    over: 'appHoursOver',
    under: 'appHoursUnder',
    missing: 'appHoursMissing',
};

type AppHoursSortable = Pick<AppHoursLogEntry, 'deltaSeconds' | 'startTime'>;

/**
 * The one ordering used both by the calibration preview and by the shared log
 * blocks: over/under by the size of the difference, missing by newest start.
 */
export function sortAppHoursEntries<T extends AppHoursSortable>(
    state: AppHoursLogState,
    entries: readonly T[]
): T[] {
    return [...entries].sort((a, b) =>
        state === 'missing'
            ? b.startTime - a.startTime
            : Math.abs(b.deltaSeconds) - Math.abs(a.deltaSeconds)
    );
}

export function countAppHoursStates(
    entries: readonly Pick<AppHoursLogEntry, 'state'>[]
): Record<AppHoursLogState, number> {
    const counts: Record<AppHoursLogState, number> = { over: 0, under: 0, missing: 0 };
    for (const entry of entries) {
        counts[entry.state] += 1;
    }
    return counts;
}

export function countDanglingEntries(
    dangling: readonly Pick<DanglingRefIssue, 'kind' | 'count'>[],
    kind: DanglingRefIssue['kind']
): number {
    return dangling
        .filter((issue) => issue.kind === kind)
        .reduce((total, issue) => total + issue.count, 0);
}

const APP_HOURS_SPEC: {
    state: AppHoursLogState;
    label: string;
    field: string;
}[] = [
    {
        state: 'over',
        label: 'pomodoros whose app hours exceed their total',
        field: APP_HOURS_LOG_FIELDS.over,
    },
    {
        state: 'under',
        label: 'pomodoros whose app hours fall short of their total',
        field: APP_HOURS_LOG_FIELDS.under,
    },
    {
        state: 'missing',
        label: 'pomodoros with no app breakdown',
        field: APP_HOURS_LOG_FIELDS.missing,
    },
];

const appHoursLine = (entry: AppHoursLogEntry, formatTime: FormatLogTime): string =>
    `session=${entry.sessionId} start=${formatTime(entry.startTime)} ` +
    `spent=${formatLogHours(entry.sessionHours)} appHours=${formatLogHours(entry.appHours)} ` +
    `delta=${formatLogHours(entry.deltaSeconds / 3600)} state=${entry.state}`;

/**
 * The three app-hour blocks shared by the import log and the calibration scan
 * log. Entries are sorted the way the calibration dialog ranks them before the
 * per-group 500-line cap, so the first entries are always the worst ones.
 */
export function buildAppHoursLogGroups(
    entries: readonly AppHoursLogEntry[],
    formatTime: FormatLogTime
): LogGroup[] {
    const groups: LogGroup[] = [];
    for (const spec of APP_HOURS_SPEC) {
        const items = sortAppHoursEntries(
            spec.state,
            entries.filter((entry) => entry.state === spec.state)
        );
        pushLogGroup(groups, spec.label, spec.field, items, (entry) =>
            appHoursLine(entry, formatTime)
        );
    }
    return groups;
}
