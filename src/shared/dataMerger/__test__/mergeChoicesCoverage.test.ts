import type { SourceData } from '../dataMerger';
import { mergeWithChoices, previewMerge } from '../dataMerger';
import type { Card, KanbanBoard, List } from '../../../renderer/components/Kanban/type';
import type { PomodoroRecord } from '../../../renderer/monitor/type';

const record = (id: string, over: Partial<PomodoroRecord> = {}): PomodoroRecord => ({
    _id: id,
    apps: {},
    spentTimeInHour: 1,
    switchTimes: 0,
    startTime: 1000,
    ...over,
});

const card = (id: string, over: Partial<Card> = {}): Card => ({
    _id: id,
    title: id,
    content: '',
    sessionIds: [],
    spentTimeInHour: { estimated: 0, actual: 0 },
    ...over,
});

const list = (id: string, over: Partial<List> = {}): List => ({
    _id: id,
    title: id,
    cards: [],
    ...over,
});

const board = (id: string, lists: string[], over: Partial<KanbanBoard> = {}): KanbanBoard => ({
    _id: id,
    name: id,
    description: '',
    lists,
    focusedList: '',
    doneList: '',
    relatedSessions: [],
    spentHours: 0,
    ...over,
});

const data = (over: Partial<SourceData> = {}): SourceData => ({
    boards: {},
    cards: {},
    lists: {},
    move: [],
    records: [],
    ...over,
});

const decision = (conflicts: { id: string }[], choice: 'local' | 'import') =>
    Object.fromEntries(conflicts.map((conflict) => [conflict.id, choice]));

describe('merge conflict coverage', () => {
    // Regression: the old merger ignored reordering of cards both sides already
    // had and always kept the local sequence.
    it('treats list order among shared cards as a conflict and applies the chosen order', () => {
        const local = data({
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { cards: ['a', 'b'] }) },
            cards: { a: card('a', { title: 'A' }), b: card('b', { title: 'B' }) },
        });
        const imported = data({
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { cards: ['b', 'a'] }) },
            cards: { a: card('a', { title: 'A' }), b: card('b', { title: 'B' }) },
        });
        const preview = previewMerge(local, imported);
        const order = preview.conflicts.find((c) => c.id === 'list-order:l');
        expect(order).toMatchObject({ kind: 'list-order', entityId: 'l' });

        const importedOrder = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(importedOrder.lists.l.cards).toEqual(['b', 'a']);
        const localOrder = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'local')
        ).merged;
        expect(localOrder.lists.l.cards).toEqual(['a', 'b']);
    });

    // Regression: cloneList only walked imported lists, so a card moved out of
    // a local-only list stayed there while also being appended to the new one.
    it('does not duplicate a card when the old list exists only locally', () => {
        const local = data({
            boards: { b: board('b', ['old']) },
            lists: { old: list('old', { title: 'Old', cards: ['c'] }) },
            cards: { c: card('c') },
        });
        const imported = data({
            boards: { b: board('b', ['new']) },
            lists: { new: list('new', { title: 'New', cards: ['c'] }) },
            cards: { c: card('c') },
        });
        const preview = previewMerge(local, imported);
        expect(preview.conflicts.map((c) => c.id)).toEqual(['card-position:c']);

        const chosen = mergeWithChoices(local, imported, { 'card-position:c': 'import' }).merged;
        expect(chosen.lists.old.cards).toEqual([]);
        expect(chosen.lists.new.cards).toEqual(['c']);
        expect(chosen.boards.b.lists).toEqual(['old', 'new']);
    });

    // Regression: existing card fields were merged with ad-hoc rules (labels
    // overwritten wholesale, estimated/createdTime never merged) and actual
    // hours came from whichever side's card was kept.
    it('asks field by field for existing cards and recomputes actual from final sessions', () => {
        const s = record('s', { spentTimeInHour: 2 });
        const local = data({
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { cards: ['c'] }) },
            cards: {
                c: card('c', {
                    title: 'Local title',
                    content: 'local body',
                    labels: [{ name: 'local', color: '#000' }],
                    sessionIds: [],
                    spentTimeInHour: { estimated: 1, actual: 0 },
                }),
            },
            records: [s],
        });
        const imported = data({
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { cards: ['c'] }) },
            cards: {
                c: card('c', {
                    title: 'Import title',
                    content: 'import body',
                    labels: [{ name: 'import', color: '#fff' }],
                    sessionIds: ['s'],
                    spentTimeInHour: { estimated: 3, actual: 2 },
                }),
            },
            records: [s],
        });
        const preview = previewMerge(local, imported);
        expect(preview.conflicts.map((c) => c.id).sort()).toEqual([
            'card-field:c:content',
            'card-field:c:estimated',
            'card-field:c:labels',
            'card-field:c:title',
            'session-binding:s',
        ]);
        expect(
            preview.conflicts.filter((c) => c.kind === 'card-field').every((c) => c.board === 'b')
        ).toBe(true);

        const importedWins = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(importedWins.cards.c).toMatchObject({
            title: 'Import title',
            content: 'import body',
            labels: [{ name: 'import', color: '#fff' }],
            sessionIds: ['s'],
            spentTimeInHour: { estimated: 3, actual: 2 },
        });

        const localWins = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'local')
        ).merged;
        expect(localWins.cards.c).toMatchObject({
            title: 'Local title',
            content: 'local body',
            labels: [{ name: 'local', color: '#000' }],
            sessionIds: [],
            spentTimeInHour: { estimated: 1, actual: 0 },
        });
    });

    // Regression: unioning sessionIds let one pomodoro appear on two cards and
    // double-counted it in both cards' actual hours.
    it('keeps one owner for a session when both sides bound it to different cards', () => {
        const s = record('s', { spentTimeInHour: 4, boardId: 'b' });
        const base = {
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { cards: ['c1', 'c2'] }) },
            records: [s],
        };
        const local = data({
            ...base,
            cards: {
                c1: card('c1', { sessionIds: ['s'], spentTimeInHour: { estimated: 0, actual: 4 } }),
                c2: card('c2'),
            },
        });
        const imported = data({
            ...base,
            cards: {
                c1: card('c1'),
                c2: card('c2', { sessionIds: ['s'], spentTimeInHour: { estimated: 0, actual: 4 } }),
            },
        });
        const preview = previewMerge(local, imported);
        expect(preview.conflicts.map((c) => c.id)).toEqual(['session-binding:s']);

        const toImport = mergeWithChoices(local, imported, {
            'session-binding:s': 'import',
        }).merged;
        expect(toImport.cards.c1.sessionIds).toEqual([]);
        expect(toImport.cards.c1.spentTimeInHour.actual).toBe(0);
        expect(toImport.cards.c2.sessionIds).toEqual(['s']);
        expect(toImport.cards.c2.spentTimeInHour.actual).toBe(4);

        const keepLocal = mergeWithChoices(local, imported, {
            'session-binding:s': 'local',
        }).merged;
        expect(keepLocal.cards.c1.sessionIds).toEqual(['s']);
        expect(keepLocal.cards.c2.sessionIds).toEqual([]);
    });

    // Regression: moving a card across boards left existing sessions with the
    // old boardId, so the old board kept their hours while the new one showed 0.
    it('moves existing sessions to the target board when the imported card placement wins', () => {
        const s = record('s', { spentTimeInHour: 5, boardId: 'a' });
        const local = data({
            boards: { a: board('a', ['la']), b: board('b', ['lb']) },
            lists: {
                la: list('la', { cards: ['c'] }),
                lb: list('lb', { cards: [] }),
            },
            cards: { c: card('c', { sessionIds: ['s'] }) },
            records: [s],
        });
        const imported = data({
            boards: { a: board('a', ['la']), b: board('b', ['lb']) },
            lists: {
                la: list('la', { cards: [] }),
                lb: list('lb', { cards: ['c'] }),
            },
            cards: { c: card('c', { sessionIds: ['s'] }) },
            records: [{ ...s, boardId: 'b' }],
        });

        const moved = mergeWithChoices(local, imported, {
            'card-position:c': 'import',
            'session-board:s': 'import',
        }).merged;
        expect(moved.records).toEqual([expect.objectContaining({ _id: 's', boardId: 'b' })]);
        expect(moved.boards.a.spentHours).toBe(0);
        expect(moved.boards.a.relatedSessions).toEqual([]);
        expect(moved.boards.b.spentHours).toBe(5);
        expect(moved.boards.b.relatedSessions).toEqual(['s']);

        const stayed = mergeWithChoices(local, imported, {
            'card-position:c': 'local',
            'session-board:s': 'local',
        }).merged;
        expect(stayed.records).toEqual([expect.objectContaining({ _id: 's', boardId: 'a' })]);
        expect(stayed.boards.a.spentHours).toBe(5);
        expect(stayed.boards.b.spentHours).toBe(0);
    });

    // Regression: existing session edits were discarded by the merge, and an
    // unassigned session's project could only be changed by taking one side.
    it('asks separately for existing session fields and an unassigned session project', () => {
        const local = data({
            boards: { a: board('a', ['la']), b: board('b', ['lb']) },
            lists: { la: list('la'), lb: list('lb') },
            records: [record('s', { spentTimeInHour: 1, boardId: 'a', switchTimes: 2 })],
        });
        const imported = data({
            boards: { a: board('a', ['la']), b: board('b', ['lb']) },
            lists: { la: list('la'), lb: list('lb') },
            records: [record('s', { spentTimeInHour: 3, boardId: 'b', switchTimes: 4 })],
        });

        const preview = previewMerge(local, imported);
        expect(preview.conflicts.map((c) => c.id).sort()).toEqual([
            'session-board:s',
            'session-field:s',
        ]);

        const importWins = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(importWins.records[0]).toMatchObject({
            spentTimeInHour: 3,
            switchTimes: 4,
            boardId: 'b',
        });
        expect(importWins.boards.b.spentHours).toBe(3);

        const localWins = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'local')
        ).merged;
        expect(localWins.records[0]).toMatchObject({
            spentTimeInHour: 1,
            switchTimes: 2,
            boardId: 'a',
        });
    });

    // Regression: list titles were overwritten unconditionally and board
    // cardView followed whichever board was visited later.
    it('asks for list titles and board fields', () => {
        const local = data({
            boards: {
                b: board('b', ['l'], {
                    name: 'Local board',
                    description: 'local',
                    pin: true,
                    cardView: 'title',
                }),
            },
            lists: { l: list('l', { title: 'Local list' }) },
        });
        const imported = data({
            boards: {
                b: board('b', ['l'], {
                    name: 'Import board',
                    description: 'imported',
                    pin: false,
                    cardView: 'full',
                }),
            },
            lists: { l: list('l', { title: 'Import list' }) },
        });

        const preview = previewMerge(local, imported);
        expect(preview.conflicts.map((c) => c.id).sort()).toEqual([
            'board-field:b:cardView',
            'board-field:b:description',
            'board-field:b:name',
            'board-field:b:pin',
            'list-title:l',
        ]);
        const chosen = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(chosen.boards.b).toMatchObject({
            name: 'Import board',
            description: 'imported',
            pin: false,
            cardView: 'full',
        });
        expect(chosen.lists.l.title).toBe('Import list');
    });

    // Regression: skipping an imported-only group must also drop references to
    // it instead of leaving cards/lists or fresh cards' sessions dangling.
    it('lists imported-only entities in optional groups and skips a whole group on request', () => {
        const local = data({
            boards: { b: board('b', ['l']) },
            lists: { l: list('l', { title: 'Local', cards: ['c1'] }) },
            cards: { c1: card('c1') },
            records: [record('s1')],
        });
        const imported = data({
            boards: {
                b: board('b', ['l', 'newlist']),
                b2: board('b2', ['l2']),
            },
            lists: {
                l: list('l', { title: 'Imported', cards: ['c1'] }),
                newlist: list('newlist', { cards: ['newcard'] }),
                l2: list('l2', { cards: [] }),
            },
            cards: {
                c1: card('c1'),
                newcard: card('newcard', { sessionIds: ['news'] }),
            },
            records: [record('s1'), record('news')],
        });
        const preview = previewMerge(local, imported);
        expect(preview.optional).toEqual([
            { id: 'optional:boards', kind: 'boards', count: 1, defaultChoice: 'import' },
            { id: 'optional:lists', kind: 'lists', count: 2, defaultChoice: 'import' },
            { id: 'optional:cards', kind: 'cards', count: 1, defaultChoice: 'import' },
            { id: 'optional:records', kind: 'records', count: 1, defaultChoice: 'import' },
        ]);

        const choices = {
            ...decision(preview.conflicts, 'local'),
            'optional:cards': 'local' as const,
            'optional:records': 'local' as const,
            'optional:lists': 'local' as const,
            'optional:boards': 'local' as const,
        };
        const skipped = mergeWithChoices(local, imported, choices).merged;
        expect(Object.keys(skipped.boards)).toEqual(['b']);
        expect(Object.keys(skipped.lists)).toEqual(['l']);
        expect(skipped.boards.b.lists).toEqual(['l']);
        expect(Object.keys(skipped.cards)).toEqual(['c1']);
        expect(skipped.lists.l.cards).toEqual(['c1']);
        expect(skipped.records.map((r) => r._id)).toEqual(['s1']);
    });

    // Regression: the old dedupe seeded only the local timestamps and added
    // nothing while walking imported moves, dropping unrelated same-time rows.
    it('deduplicates moves by whole row identity and keeps same-time moves of different cards', () => {
        const local = data({
            move: [{ cardId: 'a', fromListId: 'l1', toListId: 'l2', time: 10 }],
        });
        const imported = data({
            move: [
                { cardId: 'a', fromListId: 'l1', toListId: 'l2', time: 10 },
                { cardId: 'b', fromListId: 'l1', toListId: 'l3', time: 10 },
                { cardId: 'b', fromListId: 'l1', toListId: 'l3', time: 10 },
            ],
        });
        const merged = mergeWithChoices(local, imported, {}).merged;
        expect(merged.move).toHaveLength(2);
        expect(merged.move.map((m) => m.cardId).sort()).toEqual(['a', 'b']);
    });

    // Regression: conflict order used to follow object key insertion order,
    // making the dialog reorder depending on how the data map was built.
    it('orders conflicts deterministically regardless of object key insertion order', () => {
        const imported = data({
            boards: {
                a: board('a', ['l'], { name: 'Import A' }),
                b: board('b', ['l2'], { name: 'Import B' }),
            },
            lists: { l: list('l'), l2: list('l2') },
            cards: {
                c1: card('c1', { title: 'Import 1' }),
                c2: card('c2', { title: 'Import 2' }),
            },
        });
        const local = (reverse: boolean) =>
            data({
                boards: reverse
                    ? {
                          b: board('b', ['l2'], { name: 'Local B' }),
                          a: board('a', ['l'], { name: 'Local A' }),
                      }
                    : {
                          a: board('a', ['l'], { name: 'Local A' }),
                          b: board('b', ['l2'], { name: 'Local B' }),
                      },
                lists: { l: list('l'), l2: list('l2') },
                cards: reverse
                    ? { c2: card('c2', { title: 'Local 2' }), c1: card('c1', { title: 'Local 1' }) }
                    : {
                          c1: card('c1', { title: 'Local 1' }),
                          c2: card('c2', { title: 'Local 2' }),
                      },
            });
        const ids = (reverse: boolean) =>
            previewMerge(local(reverse), imported).conflicts.map((conflict) => conflict.id);

        expect(ids(false)).toEqual([
            'card-field:c1:title',
            'card-field:c2:title',
            'board-field:a:name',
            'board-field:b:name',
        ]);
        expect(ids(true)).toEqual(ids(false));
    });
});
