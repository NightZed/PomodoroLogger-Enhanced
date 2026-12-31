import { DBs, loadDBs, runInTransaction } from './index';
import { repairData, scanDataIssues } from './dataRepair';
import type { Card, KanbanBoard, List } from '../../renderer/components/Kanban/type';

const repo = (name: 'cardsDB' | 'listsDB' | 'kanbanDB' | 'moveDB' | 'sessionDB') =>
    (DBs as any)[name] as {
        insert: (doc: any) => Promise<unknown>;
        find: (query?: any) => Promise<any[]>;
        clearSync: () => void;
    };

const clearAll = () => {
    runInTransaction(() => {
        for (const name of ['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB'] as const) {
            repo(name).clearSync();
        }
    });
};

const board = (id: string, lists: string[]): KanbanBoard => ({
    _id: id,
    name: id,
    description: '',
    lists,
    focusedList: lists[0] ?? '',
    doneList: lists[lists.length - 1] ?? '',
    relatedSessions: [],
    spentHours: 0,
});

const list = (id: string, cards: string[]): List => ({ _id: id, title: id, cards });

const card = (id: string, sessionIds: string[], actual = 0, over: Partial<Card> = {}): Card => ({
    _id: id,
    title: id,
    content: '',
    sessionIds,
    spentTimeInHour: { estimated: 0, actual },
    ...over,
});

/**
 * b1/l1 is the healthy path, with three kinds of dangling entries seeded in.
 * l2 is an orphan list (no board names it) holding c2 and c3; c4 is named by
 * nothing at all. Moves: m1 is fine, m2 points at a missing card, m3 starts at
 * a missing list.
 */
const seed = async () => {
    await repo('kanbanDB').insert([board('b1', ['l1', 'goneList'])]);
    await repo('listsDB').insert([list('l1', ['c1', 'goneCard', 'c1']), list('l2', ['c2', 'c3'])]);
    await repo('cardsDB').insert([
        card('c1', ['s1', 'goneSession', 's1'], 2, {
            icon: 'read',
            color: '#0079bf',
            colorStyle: 'border',
        }),
        card('c2', ['s1'], 1),
        card('c3', [], 0),
        card('c4', [], 0.5),
    ]);
    await repo('sessionDB').insert([
        { _id: 's1', startTime: 1, spentTimeInHour: 1, boardId: 'b1' },
    ]);
    await repo('moveDB').insert([
        { cardId: 'c1', fromListId: 'l1', toListId: 'l1', time: 1 },
        { cardId: 'goneCard', fromListId: 'l1', toListId: 'l1', time: 2 },
        { cardId: 'c1', fromListId: 'goneList', toListId: 'l1', time: 3 },
    ]);
};

const allCards = () => repo('cardsDB').find({});
const allLists = () => repo('listsDB').find({});
const allMoves = () => repo('moveDB').find({});

describe('data check', () => {
    beforeEach(async () => {
        await loadDBs(['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB']);
        clearAll();
        await seed();
    });

    it('separates cards left behind by a dead list from cards no list names', async () => {
        const report = await scanDataIssues();

        expect(report.detachedCards.map((card) => card._id).sort()).toStrictEqual(['c2', 'c3']);
        expect(report.detachedCards.map((card) => card.listTitle)).toStrictEqual(['l2', 'l2']);
        expect(report.detachedCards.map((card) => card.listId)).toStrictEqual(['l2', 'l2']);
        expect(report.orphanCards.map((card) => card._id)).toStrictEqual(['c4']);
        expect(report.lists.map((entry) => entry._id)).toStrictEqual(['l2']);
        // c2 is worth 1h, so it sorts before c3 (no time recorded).
        expect(report.detachedCards[0]._id).toBe('c2');
    });

    it('counts dead move rows and every kind of dangling reference', async () => {
        const report = await scanDataIssues();

        expect(report.moves).toStrictEqual({ total: 2, cardCount: 2 });

        const byKind = new Map(report.dangling.map((issue) => [issue.kind, issue]));
        // b1 names `goneList`.
        expect(byKind.get('boardLists')).toMatchObject({
            ownerId: 'b1',
            count: 1,
            ids: [{ id: 'goneList', times: 1 }],
        });
        // l1 names `goneCard` and c1 twice; ids come in first-seen order.
        expect(byKind.get('listCards')).toMatchObject({
            ownerId: 'l1',
            count: 2,
            ids: [
                { id: 'c1', times: 2 },
                { id: 'goneCard', times: 1 },
            ],
        });
        // c1 names `goneSession` and s1 twice.
        expect(byKind.get('cardSessions')).toMatchObject({
            ownerId: 'c1',
            count: 2,
            ids: [
                { id: 's1', times: 2 },
                { id: 'goneSession', times: 1 },
            ],
        });
    });

    it('deletes the chosen rows and repairs the chosen arrays', async () => {
        const result = await repairData({
            cardIds: ['c2', 'c3', 'c4'],
            listIds: ['l2'],
            removeOrphanMoves: true,
            listCardRefIds: ['l1'],
            boardListRefIds: ['b1'],
            cardSessionRefIds: ['c1'],
            boardSessionIds: [],
        });

        expect(result.removedCards.sort()).toStrictEqual(['c2', 'c3', 'c4']);
        expect(result.removedLists).toStrictEqual(['l2']);
        expect(result.removedMoves).toBe(2);
        // l1: goneCard + duplicate c1; b1: goneList; c1: goneSession + duplicate s1.
        expect(result.repairedRefs).toBe(5);

        expect((await allCards()).map((row) => row._id)).toStrictEqual(['c1']);
        expect((await allLists()).map((row) => row._id)).toStrictEqual(['l1']);
        expect((await allLists())[0].cards).toStrictEqual(['c1']);
        expect((await repo('kanbanDB').find({ _id: 'b1' }))[0].lists).toStrictEqual(['l1']);
        expect((await repo('cardsDB').find({ _id: 'c1' }))[0]).toMatchObject({
            sessionIds: ['s1'],
            icon: 'read',
            color: '#0079bf',
            colorStyle: 'border',
        });
        expect((await allMoves()).map((row) => row.time)).toStrictEqual([1]);
    });

    it('leaves nothing for a second check to find', async () => {
        await repairData({
            cardIds: ['c2', 'c3', 'c4'],
            listIds: ['l2'],
            removeOrphanMoves: true,
            listCardRefIds: ['l1'],
            boardListRefIds: ['b1'],
            cardSessionRefIds: ['c1'],
            boardSessionIds: [],
        });

        await expect(scanDataIssues()).resolves.toStrictEqual({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            // `s1` has no app breakdown, which is reported separately.
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: { fixable: [], blocked: [] },
        });
    });

    it('only touches what was selected', async () => {
        // Keep everything but the dead move rows.
        await repairData({
            cardIds: [],
            listIds: [],
            removeOrphanMoves: true,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: [],
        });

        expect(await allCards()).toHaveLength(4);
        expect(await allLists()).toHaveLength(2);
        // The dead reference is still there: the user did not tick that repair.
        expect((await allLists())[0].cards).toStrictEqual(['c1', 'goneCard', 'c1']);
        expect(await allMoves()).toHaveLength(1);
    });

    it('removes a deleted card from the lists that still name it', async () => {
        // Removing c1 while l1 keeps its `cards` array drops the id with it, so
        // the operation cannot create the dangling reference it just cleaned.
        await repairData({
            cardIds: ['c1'],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: [],
        });

        expect((await allLists()).find((row) => row._id === 'l1').cards).toStrictEqual([
            'goneCard',
        ]);
    });
});

/**
 * Invalid-board pomodoros: the card can place the pomodoro on a board, or it
 * cannot. b1/l1 and b2/l2 are live lists; l3 is an orphan list; c4 is in no
 * list. sValid is already on a live board, sLoose has no card at all.
 */
const seedInvalidBoards = async () => {
    await repo('kanbanDB').insert([
        { ...board('b1', ['l1']), name: 'Work' },
        { ...board('b2', ['l2']), name: 'Study' },
    ]);
    await repo('listsDB').insert([list('l1', ['c1']), list('l2', ['c2']), list('l3', ['c3'])]);
    await repo('cardsDB').insert([
        card('c1', ['sMissing', 'sDead', 'sValid', 'sAmbig'], 2),
        card('c2', ['sAmbig'], 1),
        card('c3', ['sDetached', 'sDetached'], 1),
        card('c4', ['sOrphan'], 1),
    ]);
    await repo('sessionDB').insert([
        { _id: 'sValid', startTime: 1, spentTimeInHour: 1, boardId: 'b1' },
        { _id: 'sDead', startTime: 2, spentTimeInHour: 0.25, boardId: 'goneBoard' },
        { _id: 'sAmbig', startTime: 3, spentTimeInHour: 0.5, boardId: 'goneBoard' },
        { _id: 'sDetached', startTime: 4, spentTimeInHour: 0.5 },
        { _id: 'sMissing', startTime: 5, spentTimeInHour: 0.5 },
        { _id: 'sOrphan', startTime: 6, spentTimeInHour: 0.25, boardId: 'goneBoard' },
        { _id: 'sLoose', startTime: 7, spentTimeInHour: 0.25 },
    ]);
};

describe('invalid board sessions', () => {
    beforeEach(async () => {
        await loadDBs(['cardsDB', 'listsDB', 'kanbanDB', 'moveDB', 'sessionDB']);
        clearAll();
        await seedInvalidBoards();
    });

    it('splits invalid-board pomodoros into fixable and blocked, by start time', async () => {
        const report = await scanDataIssues();

        expect(report.invalidBoardSessions).toStrictEqual({
            fixable: [
                { _id: 'sDead', startTime: 2, boardId: 'b1', boardName: 'Work' },
                { _id: 'sMissing', startTime: 5, boardId: 'b1', boardName: 'Work' },
            ],
            blocked: [
                {
                    _id: 'sAmbig',
                    startTime: 3,
                    cards: [
                        { _id: 'c1', title: 'c1' },
                        { _id: 'c2', title: 'c2' },
                    ],
                    reason: 'ambiguous',
                },
                {
                    _id: 'sDetached',
                    startTime: 4,
                    cards: [{ _id: 'c3', title: 'c3' }],
                    reason: 'detached',
                },
                {
                    _id: 'sOrphan',
                    startTime: 6,
                    cards: [{ _id: 'c4', title: 'c4' }],
                    reason: 'orphan',
                },
            ],
        });
    });

    it('aligns only the chosen fixable pomodoros and updates the target board', async () => {
        const result = await repairData({
            cardIds: [],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: ['sMissing', 'sDead', 'sAmbig', 'sValid', 'sLoose', 'goneSession'],
        });

        expect(result.fixedBoardSessions).toBe(2);
        const sessions = await repo('sessionDB').find({});
        const byId = new Map(sessions.map((row) => [row._id, row]));
        expect(byId.get('sMissing').boardId).toBe('b1');
        expect(byId.get('sDead').boardId).toBe('b1');
        // Blocked, already valid, card-less and unknown ids stay untouched.
        expect(byId.get('sAmbig').boardId).toBe('goneBoard');
        expect(byId.get('sDetached').boardId).toBeUndefined();
        expect(byId.get('sOrphan').boardId).toBe('goneBoard');
        expect(byId.get('sValid').boardId).toBe('b1');
        expect(byId.get('sLoose').boardId).toBeUndefined();

        const work = (await repo('kanbanDB').find({ _id: 'b1' }))[0];
        expect(work.spentHours).toBe(0.75);
        expect([...work.relatedSessions].sort()).toStrictEqual(['sDead', 'sMissing']);
        expect(result.updatedBoards.b1.spentHours).toBe(0.75);
        // Cards stay as they were; the pomodoro's own hours do not change.
        expect((await repo('cardsDB').find({ _id: 'c1' }))[0].spentTimeInHour.actual).toBe(2);
        expect(byId.get('sMissing').spentTimeInHour).toBe(0.5);
    });

    it('does not count a session again when the board already lists it', async () => {
        // A stale summary can already name the session before boardId is fixed.
        (DBs as any).kanbanDB.updateSync(
            { _id: 'b1' },
            { $set: { relatedSessions: ['sMissing'], spentHours: 0.5 } }
        );
        const first = await repairData({
            cardIds: [],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: ['sMissing'],
        });
        expect(first.fixedBoardSessions).toBe(1);

        const second = await repairData({
            cardIds: [],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: ['sMissing', 'sDead'],
        });

        expect(second.fixedBoardSessions).toBe(1);
        const work = (await repo('kanbanDB').find({ _id: 'b1' }))[0];
        // 0.5 already counted for sMissing, plus sDead's 0.25.
        expect(work.spentHours).toBe(0.75);
        expect(work.relatedSessions.filter((id: string) => id === 'sMissing')).toHaveLength(1);
        expect((await repo('sessionDB').find({ _id: 'sMissing' }))[0].boardId).toBe('b1');
    });

    it('does not place a pomodoro on the board of a card deleted in the same repair', async () => {
        const result = await repairData({
            cardIds: ['c1'],
            listIds: [],
            removeOrphanMoves: false,
            listCardRefIds: [],
            boardListRefIds: [],
            cardSessionRefIds: [],
            boardSessionIds: ['sMissing', 'sDead'],
        });

        expect(result.fixedBoardSessions).toBe(0);
        const byId = new Map((await repo('sessionDB').find({})).map((row: any) => [row._id, row]));
        expect(byId.get('sMissing').boardId).toBeUndefined();
        expect(byId.get('sDead').boardId).toBe('goneBoard');
        expect((await repo('kanbanDB').find({ _id: 'b1' }))[0].spentHours).toBe(0);
    });
});
