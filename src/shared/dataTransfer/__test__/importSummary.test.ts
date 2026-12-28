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
        apps: { Chrome: { appName: 'Chrome', spentTimeInHour: 0.25, titleSpentTime: {} } },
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
            detachedCards: 2,
            orphanCards: 1,
            orphanLists: 1,
            deadMoves: 2,
            // Only c1 is inside a live list; the orphan cards are handled when
            // they are restored or deleted.
            danglingBoardLists: 0,
            danglingListCards: 0,
            danglingCardSessions: 1,
            // s5 has a live board and no card; s2/s3 are card-less and
            // boardless; s4 is on a card but its board is gone.
            boardless: 2,
            unassigned: 1,
            invalidBoardFixable: 1,
            invalidBoardBlocked: 0,
            appHoursOver: 0,
            appHoursUnder: 0,
            appHoursMissing: 0,
            rehomed: 1,
        });
        expect(summary.unassignedBoards).toEqual([{ boardId: 'b1', boardName: 'b1', count: 1 }]);
    });

    it('counts every dangling owner kind by entries, including repeated ids', () => {
        const data: SourceData = {
            boards: { b1: board('b1', ['l1', 'goneList', 'l1']) },
            lists: { l1: list('l1', ['c1', 'goneCard', 'c1']) },
            cards: { c1: card('c1', ['s1', 'goneSession', 'goneSession']) },
            move: [],
            records: [record('s1')],
        };

        const summary = analyzeImport(data, []);

        expect({
            boardLists: summary.counts.danglingBoardLists,
            listCards: summary.counts.danglingListCards,
            cardSessions: summary.counts.danglingCardSessions,
        }).toEqual({ boardLists: 2, listCards: 2, cardSessions: 2 });
    });

    it('writes one group per kind, with only fields that exist', () => {
        const groups = buildImportLogGroups(seed(), [{ cardId: 'c3', listId: 'l1' }], formatTime);
        expect(groups.map((group) => group.title)).toEqual([
            'cards from deleted boards or lists (detachedCards=2)',
            'cards outside every list (orphanCards=1)',
            'lists not referenced by any board (orphanLists=1)',
            'move records naming missing cards or lists (deadMoves=2)',
            'cards naming missing pomodoros (danglingCardSessions=1)',
            'pomodoros on a card with an invalid board, fixable automatically (invalidBoardFixable=1)',
            'pomodoros without a card or a valid board (boardless=2)',
            'pomodoros on a valid board but not on any card (unassigned=1)',
            'cards put back into a list by move records (rehomed=1)',
        ]);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        expect(byTitle.get('cards from deleted boards or lists (detachedCards=2)')?.lines).toEqual([
            'card=c2 title="c2" spent=0.00h sessions=1 list=l2 listTitle="l2"',
            'card=c4 title="c4" spent=0.00h sessions=0 list=l2 listTitle="l2"',
        ]);
        expect(byTitle.get('cards outside every list (orphanCards=1)')?.lines).toEqual([
            'card=c3 title="c3" spent=0.00h sessions=0',
        ]);
        expect(byTitle.get('lists not referenced by any board (orphanLists=1)')?.lines).toEqual([
            'list=l2 title="l2"',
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
            byTitle.get('cards naming missing pomodoros (danglingCardSessions=1)')?.lines
        ).toEqual(['card=c1 title="c1" session=goneSession']);

        expect(
            byTitle.get('pomodoros without a card or a valid board (boardless=2)')?.lines
        ).toEqual([
            'session=s2 board=goneBoard start=T1700000000000 spent=0.25h apps=1',
            'session=s3 start=T1700000000000 spent=0.25h apps=1',
        ]);
        expect(
            byTitle.get('pomodoros on a valid board but not on any card (unassigned=1)')?.lines
        ).toEqual(['session=s5 board=b1 start=T1700000000000 spent=0.25h apps=1']);
        expect(
            byTitle.get(
                'pomodoros on a card with an invalid board, fixable automatically (invalidBoardFixable=1)'
            )?.lines
        ).toEqual([
            'session=s4 board=goneBoard start=T1700000000000 spent=0.25h apps=1 target=b1 name="b1"',
        ]);
        expect(
            byTitle.get('cards put back into a list by move records (rehomed=1)')?.lines
        ).toEqual(['card=c3 title="c3" list=l1 by=move']);
    });

    it('writes every dangling kind, blocked invalid-board pomodoros and app-hour mismatches', () => {
        const app = (spentTimeInHour: number) => ({
            Chrome: { appName: 'Chrome', spentTimeInHour, titleSpentTime: {} },
        });
        const data: SourceData = {
            boards: { b1: board('b1', ['l1', 'goneList', 'l1']) },
            lists: { l1: list('l1', ['c1', 'goneCard', 'c1']), l2: list('l2', ['c2']) },
            cards: { c1: card('c1', ['s1', 'goneSession', 'goneSession']), c2: card('c2', ['s2']) },
            move: [],
            records: [
                record('s1', { spentTimeInHour: 0.25, apps: app(0.5) }),
                record('s2', { boardId: 'goneBoard' }),
                record('s3', { spentTimeInHour: 0.5, apps: app(0.25) }),
            ],
        };

        const summary = analyzeImport(data, []);
        expect(summary.counts).toMatchObject({
            detachedCards: 1,
            orphanCards: 0,
            orphanLists: 1,
            danglingBoardLists: 2,
            danglingListCards: 2,
            danglingCardSessions: 2,
            boardless: 0,
            unassigned: 1,
            invalidBoardFixable: 0,
            invalidBoardBlocked: 1,
            appHoursOver: 1,
            appHoursUnder: 1,
            appHoursMissing: 0,
        });

        const groups = buildImportLogGroups(data, [], formatTime);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        expect(byTitle.get('boards naming missing lists (danglingBoardLists=2)')?.lines).toEqual([
            'board=b1 name="b1" list=l1 times=2',
            'board=b1 name="b1" list=goneList',
        ]);
        expect(byTitle.get('lists naming missing cards (danglingListCards=2)')?.lines).toEqual([
            'list=l1 title="l1" card=c1 times=2',
            'list=l1 title="l1" card=goneCard',
        ]);
        expect(
            byTitle.get('cards naming missing pomodoros (danglingCardSessions=2)')?.lines
        ).toEqual(['card=c1 title="c1" session=goneSession times=2']);
        expect(
            byTitle.get(
                'pomodoros on a card with an invalid board, blocked by their cards (invalidBoardBlocked=1)'
            )?.lines
        ).toEqual([
            'session=s2 board=goneBoard start=T1700000000000 spent=0.25h apps=1 cards=c2 reason=detached',
        ]);
        expect(
            byTitle.get('pomodoros whose app hours exceed their total (appHoursOver=1)')?.lines
        ).toEqual([
            'session=s1 start=T1700000000000 spent=0.25h appHours=0.50h delta=0.25h state=over',
        ]);
        expect(
            byTitle.get('pomodoros whose app hours fall short of their total (appHoursUnder=1)')
                ?.lines
        ).toEqual([
            'session=s3 start=T1700000000000 spent=0.50h appHours=0.25h delta=-0.25h state=under',
        ]);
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
        expect(shown).toBe(500);
        expect(moves?.title).toBe(
            'move records naming missing cards or lists (deadMoves=501, showing 500)'
        );
        expect(moves?.more).toBe(1);
    });

    it('writes the missing group and sorts app-hour groups by severity', () => {
        const app = (spentTimeInHour: number) => ({
            Chrome: { appName: 'Chrome', spentTimeInHour, titleSpentTime: {} },
        });
        const data: SourceData = {
            boards: {},
            lists: {},
            cards: {},
            move: [],
            records: [
                record('small-over', {
                    startTime: 1000,
                    spentTimeInHour: 1,
                    apps: app(1.05),
                }),
                record('big-over', {
                    startTime: 2000,
                    spentTimeInHour: 1,
                    apps: app(1.5),
                }),
                record('old-missing', {
                    startTime: 3000,
                    spentTimeInHour: 1,
                    apps: {},
                }),
                record('new-missing', {
                    startTime: 4000,
                    spentTimeInHour: 0.5,
                    apps: {},
                }),
            ],
        };

        const groups = buildImportLogGroups(data, [], formatTime);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        expect(
            byTitle
                .get('pomodoros whose app hours exceed their total (appHoursOver=2)')
                ?.lines.map((line) => line.split(' ')[0])
        ).toEqual(['session=big-over', 'session=small-over']);
        expect(byTitle.get('pomodoros with no app breakdown (appHoursMissing=2)')?.lines).toEqual([
            'session=new-missing start=T4000 spent=0.50h appHours=0.00h delta=0.50h state=missing',
            'session=old-missing start=T3000 spent=1.00h appHours=0.00h delta=1.00h state=missing',
        ]);
    });

    it('caps each app-hour group at 500 lines independently', () => {
        const app = (spentTimeInHour: number) => ({
            Chrome: { appName: 'Chrome', spentTimeInHour, titleSpentTime: {} },
        });
        const data: SourceData = {
            boards: {},
            lists: {},
            cards: {},
            move: [],
            records: [
                ...Array.from({ length: 501 }, (_, index) =>
                    record(`over-${index}`, {
                        startTime: 1000 + index,
                        spentTimeInHour: 1,
                        apps: app(1.1),
                    })
                ),
                record('under-1', { spentTimeInHour: 1, apps: app(0.9) }),
                record('missing-1', { spentTimeInHour: 1, apps: {} }),
            ],
        };

        const groups = buildImportLogGroups(data, [], formatTime);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        const over = byTitle.get(
            'pomodoros whose app hours exceed their total (appHoursOver=501, showing 500)'
        );
        expect(over?.lines).toHaveLength(500);
        expect(over?.more).toBe(1);
        expect(
            byTitle.get('pomodoros whose app hours fall short of their total (appHoursUnder=1)')
                ?.lines
        ).toHaveLength(1);
        expect(
            byTitle.get('pomodoros with no app breakdown (appHoursMissing=1)')?.lines
        ).toHaveLength(1);
    });

    it('sorts shared issue groups the way the data-check dialog ranks them', () => {
        const data: SourceData = {
            boards: { b1: board('b1', ['l1']) },
            lists: { l1: list('l1', ['c1']), l2: list('l2', ['small', 'big']) },
            cards: {
                c1: card('c1', ['sLate', 'sEarly'], 1),
                small: card('small', [], 0.5),
                big: card('big', [], 2),
            },
            move: [],
            records: [
                record('sLate', { boardId: 'gone', startTime: 200 }),
                record('sEarly', { boardId: 'gone', startTime: 100 }),
            ],
        };

        const groups = buildImportLogGroups(data, [], formatTime);
        const byTitle = new Map(groups.map((group) => [group.title, group]));

        expect(
            byTitle
                .get('cards from deleted boards or lists (detachedCards=2)')
                ?.lines.map((line) => line.split(' ')[0])
        ).toEqual(['card=big', 'card=small']);
        expect(
            byTitle
                .get(
                    'pomodoros on a card with an invalid board, fixable automatically (invalidBoardFixable=2)'
                )
                ?.lines.map((line) => line.split(' ')[0])
        ).toEqual(['session=sEarly', 'session=sLate']);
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

        expect(summary.counts.invalidBoardFixable).toBe(0);
        expect(summary.counts.invalidBoardBlocked).toBe(1);
        expect(summary.counts.boardless).toBe(0);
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
