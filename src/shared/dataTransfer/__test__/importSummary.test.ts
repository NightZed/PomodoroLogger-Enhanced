import { analyzeImport, buildImportLogGroups } from '../importSummary';
import type { SourceData } from '../../dataMerger/dataMerger';
import type { Card, KanbanBoard, List } from '../../../renderer/components/Kanban/type';
import type { PomodoroRecord } from '../../../renderer/monitor/type';

const card = (id: string, sessionIds: string[] = [], actual = 0): Card => ({
    _id: id,
    title: id,
    content: '',
    sessionIds,
    spentTimeInHour: { estimated: 0, actual },
});

const list = (id: string, cards: string[]): List => ({ _id: id, title: id, cards });

const board = (id: string, lists: string[]): KanbanBoard => ({
    _id: id,
    name: id,
    description: '',
    lists,
    focusedList: lists[0] ?? '',
    doneList: '',
    relatedSessions: [],
    spentHours: 0,
});

const record = (id: string, over: Partial<PomodoroRecord> = {}): PomodoroRecord =>
    ({
        _id: id,
        startTime: 1_700_000_000_000,
        boardId: 'b1',
        spentTimeInHour: 0.25,
        switchTimes: 1,
        screenStaticDuration: 0,
        apps: { Chrome: {} },
        switchActivities: [],
        ...over,
    }) as PomodoroRecord;

/**
 * b1/l1 is live and holds c1. l2 is an orphan list holding c2 and c4; c3 is in
 * no list. c1 names a live session and a dead one; the orphan cards also name
 * a dead one, which the data check does not report until they are restored.
 */
const seed = (): SourceData => ({
    boards: { b1: board('b1', ['l1']) },
    lists: {
        l1: list('l1', ['c1']),
        l2: list('l2', ['c2', 'c4']),
    },
    cards: {
        c1: card('c1', ['s1', 's4', 'goneSession'], 0.25),
        c2: card('c2', ['goneSession']),
        c3: card('c3'),
        c4: card('c4'),
    },
    move: [
        { cardId: 'goneCard', fromListId: 'l1', toListId: 'l2', time: 2 },
        { cardId: 'c1', fromListId: 'l1', toListId: 'goneList', time: 3 },
    ],
    records: [
        record('s1'),
        record('s2', { boardId: 'goneBoard' }),
        record('s3', { boardId: undefined }),
        record('s4', { boardId: 'goneBoard' }),
        record('s5'),
    ],
});

const formatTime = (time: number): string => `T${time}`;

describe('import summary', () => {
    it('counts what the merge left behind, using the data check rules', () => {
        const summary = analyzeImport(seed(), [{ cardId: 'c3', listId: 'l1' }]);

        expect(summary.counts).toEqual({
            // c2 and c4 are only named by the orphan list l2; c3 is in none.
            cardsOutsideLists: 3,
            deadMoves: 2,
            // Only c1 is inside a live list; the orphan cards are handled when
            // they are restored or deleted.
            danglingSessions: 1,
            // s5 has a live board and no card; s2/s3 are card-less and
            // projectless; s4 is on a card but its board is gone.
            projectless: 2,
            unassigned: 1,
            invalidProject: 1,
            rehomed: 1,
        });
        expect(summary.unassignedBoards).toEqual([{ boardId: 'b1', boardName: 'b1', count: 1 }]);
    });

    it('writes one group per kind, with only fields that exist', () => {
        const groups = buildImportLogGroups(seed(), [{ cardId: 'c3', listId: 'l1' }], formatTime);
        expect(groups.map((group) => group.title)).toEqual([
            'cards outside every live list (cardsOutsideLists=3)',
            'move records naming missing cards or lists (deadMoves=2)',
            'cards naming pomodoros that do not exist (danglingSessions=1)',
            'pomodoros without a card or a valid project (projectless=2)',
            'pomodoros on a valid board but not on any card (unassigned=1)',
            'pomodoros on a card whose project is missing or deleted (invalidProject=1)',
            'cards put back into a list by move records (rehomed=1)',
        ]);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        expect(byTitle.get('cards outside every live list (cardsOutsideLists=3)')?.lines).toEqual([
            'card=c2 title="c2" spent=0.00h sessions=1 state=detached list="l2"',
            'card=c3 title="c3" spent=0.00h sessions=0 state=orphan',
            'card=c4 title="c4" spent=0.00h sessions=0 state=detached list="l2"',
        ]);

        expect(
            byTitle.get('move records naming missing cards or lists (deadMoves=2)')?.lines
        ).toEqual([
            'card=goneCard from=l1 to=l2 time=T2',
            'card=c1 title="c1" from=l1 to=goneList time=T3',
        ]);

        // A dangling session has no row left, so no start time, duration or app
        // count can be printed for it.
        expect(
            byTitle.get('cards naming pomodoros that do not exist (danglingSessions=1)')?.lines
        ).toEqual(['card=c1 title="c1" session=goneSession']);

        expect(
            byTitle.get('pomodoros without a card or a valid project (projectless=2)')?.lines
        ).toEqual([
            'session=s2 board=goneBoard start=T1700000000000 spent=0.25h apps=1',
            'session=s3 start=T1700000000000 spent=0.25h apps=1',
        ]);
        expect(
            byTitle.get('pomodoros on a valid board but not on any card (unassigned=1)')?.lines
        ).toEqual(['session=s5 board=b1 start=T1700000000000 spent=0.25h apps=1']);
        expect(
            byTitle.get(
                'pomodoros on a card whose project is missing or deleted (invalidProject=1)'
            )?.lines
        ).toEqual(['session=s4 board=goneBoard start=T1700000000000 spent=0.25h apps=1']);
        expect(
            byTitle.get('cards put back into a list by move records (rehomed=1)')?.lines
        ).toEqual(['card=c3 title="c3" list=l1 by=move']);
    });

    it('folds each long group and reports the remainder', () => {
        const data = seed();
        data.move = Array.from({ length: 501 }, (_, index) => ({
            cardId: `gone-${index}`,
            fromListId: 'l1',
            toListId: 'l2',
            time: index,
        }));

        const groups = buildImportLogGroups(data, [], formatTime);
        const moves = groups.find((group) =>
            group.title.startsWith('move records naming missing cards or lists')
        );
        const shown = moves?.lines.length ?? 0;

        // The limit is an implementation detail; what matters is that the group
        // is folded, the header still reports the true total, and the count of
        // omitted lines adds up.
        expect(shown).toBeGreaterThan(0);
        expect(shown).toBeLessThan(data.move.length);
        expect(moves?.title).toBe(
            `move records naming missing cards or lists (deadMoves=501, showing ${shown})`
        );
        expect(moves?.more).toBe(data.move.length - shown);
    });

    it('counts records on orphan cards as assigned and treats an empty boardId as missing', () => {
        const data: SourceData = {
            boards: { b1: board('b1', ['l1']) },
            lists: { l1: list('l1', []), l2: list('l2', ['orphan']) },
            cards: { orphan: card('orphan', ['s1', 's2']) },
            move: [],
            records: [record('s1', { boardId: '' }), record('s2')],
        };

        const summary = analyzeImport(data, []);

        expect(summary.counts.invalidProject).toBe(1);
        expect(summary.counts.projectless).toBe(0);
        expect(summary.counts.unassigned).toBe(0);
        expect(summary.unassignedBoards).toEqual([]);
    });

    it('groups unassigned records by live board name', () => {
        const data: SourceData = {
            boards: {
                b1: { ...board('b1', ['l1']), name: 'Beta' },
                b2: { ...board('b2', ['l2']), name: 'Alpha' },
            },
            lists: { l1: list('l1', []), l2: list('l2', []) },
            cards: {},
            move: [],
            records: [
                record('s1', { boardId: 'b1' }),
                record('s2', { boardId: 'b1' }),
                record('s3', { boardId: 'b2' }),
            ],
        };

        const summary = analyzeImport(data, []);

        expect(summary.counts.unassigned).toBe(3);
        expect(summary.unassignedBoards).toEqual([
            { boardId: 'b2', boardName: 'Alpha', count: 1 },
            { boardId: 'b1', boardName: 'Beta', count: 2 },
        ]);
    });

    it('omits groups with nothing to report', () => {
        const groups = buildImportLogGroups(
            {
                boards: {},
                lists: {},
                cards: {},
                move: [],
                records: [],
            },
            [],
            formatTime
        );

        expect(groups).toEqual([]);
    });
});
