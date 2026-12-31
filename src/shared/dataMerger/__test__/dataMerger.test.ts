import type { SourceData } from '../dataMerger';
import { mergeWithChoices, previewMerge } from '../dataMerger';
import { case0 } from './case0';
import { case1 } from './case1';
import { case2 } from './case2';
import { case3 } from './case3';
import type { Card, KanbanBoard } from '../../../renderer/components/Kanban/type';

const emptyData = (board?: KanbanBoard): SourceData => ({
    boards: board ? { [board._id]: board } : {},
    cards: {},
    lists: {},
    move: [],
    records: [],
});

const legacyBoard = (createdTime?: number): KanbanBoard => {
    const board: KanbanBoard = {
        _id: 'board',
        name: 'board',
        description: '',
        lists: [],
        focusedList: '',
        doneList: '',
        relatedSessions: [],
        spentHours: 0,
    };
    if (createdTime !== undefined) {
        board.createdTime = createdTime;
    }

    return board;
};

const cardWith = (completedTime?: number): Card => {
    const card: Card = {
        _id: 'c',
        title: 't',
        content: '',
        sessionIds: [],
        spentTimeInHour: { estimated: 0, actual: 0 },
    };
    if (completedTime !== undefined) {
        card.completedTime = completedTime;
    }

    return card;
};

const decision = (conflicts: { id: string }[], choice: 'local' | 'import') =>
    Object.fromEntries(conflicts.map((conflict) => [conflict.id, choice]));

describe('Data Merger', () => {
    it('merges case 0 once the card position conflict is resolved toward the import', () => {
        const preview = previewMerge(case0.a, case0.b);
        expect(preview.conflicts.map((conflict) => conflict.id)).toEqual(['card-position:card_a']);

        const output = mergeWithChoices(case0.a, case0.b, {
            'card-position:card_a': 'import',
        }).merged;
        expect(output).toStrictEqual(case0.expected);
    });

    // Regression: the old merger kept a tomato referenced by two cards and
    // ordered lists by whichever cards happened to be in each list first.
    it('merges case 1 without binding a session to two cards', () => {
        const preview = previewMerge(case1.a, case1.b);
        expect(preview.conflicts.map((conflict) => conflict.id)).toEqual(['card-position:card_a']);

        const output = mergeWithChoices(case1.a, case1.b, {
            'card-position:card_a': 'import',
        }).merged;
        expect(output).toStrictEqual(case1.expected);
        expect(output.cards.card_a.sessionIds).toEqual(['sess0', 'sess1']);
        expect(output.cards.card_c.sessionIds).toEqual([]);
        expect(output.cards.card_c.spentTimeInHour.actual).toBe(0);
    });

    // Regression: the old meta merge decided card position from a move chain,
    // dropped the branch move (time 2), and overwrote fields by "latest visit".
    it('merges case 2 through explicit conflict choices instead of move chains', () => {
        const preview = previewMerge(case2.a, case2.b);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'board-field:a:description',
            'board-field:a:name',
            'board-field:a:pin',
            'card-field:card_a:content',
            'card-position:card_a',
        ]);

        const output = mergeWithChoices(
            case2.a,
            case2.b,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(output).toStrictEqual(case2.expected);
        expect(output.lists.todo.cards).toEqual(['card_a']);
        expect(output.move.map((move) => move.time)).toEqual([1, 2, 3, 10]);
    });

    // Regression: labels used to be overwritten wholesale by the imported
    // side; they now resolve through their own conflict choice.
    it('merges case 3 labels through a conflict choice', () => {
        const preview = previewMerge(case3.a, case3.b);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'card-field:card_a:labels',
            'card-field:card_b:labels',
        ]);

        const output = mergeWithChoices(
            case3.a,
            case3.b,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(output).toStrictEqual(case3.expected);
    });

    it('keeps the earliest board createdTime without asking', () => {
        const output = mergeWithChoices(
            emptyData(legacyBoard(5000)),
            emptyData(legacyBoard(3000)),
            {}
        ).merged;
        expect(output.boards.board.createdTime).toBe(3000);
    });

    it('takes createdTime from the other side when the base board has none', () => {
        const output = mergeWithChoices(
            emptyData(legacyBoard()),
            emptyData(legacyBoard(7000)),
            {}
        ).merged;
        expect(output.boards.board.createdTime).toBe(7000);
    });

    it('keeps the base createdTime when the other side has none', () => {
        const output = mergeWithChoices(
            emptyData(legacyBoard(4000)),
            emptyData(legacyBoard()),
            {}
        ).merged;
        expect(output.boards.board.createdTime).toBe(4000);
    });

    // Regression: completedTime used to take whichever side looked newer
    // instead of asking; two sides with different values are a conflict now.
    it('asks which completedTime to keep when both sides have one', () => {
        const a = emptyData();
        a.cards.c = cardWith(1000);
        const b = emptyData();
        b.cards.c = cardWith(2000);

        const preview = previewMerge(a, b);
        expect(preview.conflicts.map((conflict) => conflict.id)).toEqual([
            'card-field:c:completedTime',
        ]);
        expect(
            mergeWithChoices(a, b, { 'card-field:c:completedTime': 'import' }).merged.cards.c
                .completedTime
        ).toBe(2000);
    });

    // Regression: cardView used to follow the side with the later lastVisitTime.
    it('asks for cardView when the two sides differ instead of using lastVisitTime as a proxy', () => {
        const a = emptyData({ ...legacyBoard(), lastVisitTime: 1000, cardView: 'title' });
        const b = emptyData({ ...legacyBoard(), lastVisitTime: 2000, cardView: 'full' });

        const preview = previewMerge(a, b);
        expect(preview.conflicts.map((conflict) => conflict.id)).toEqual([
            'board-field:board:cardView',
        ]);
        expect(
            mergeWithChoices(a, b, { 'board-field:board:cardView': 'import' }).merged.boards.board
                .cardView
        ).toBe('full');
    });

    it('asks for board marks as conflicts and keeps the selected side', () => {
        const a = emptyData({
            ...legacyBoard(),
            icon: 'read',
            color: '#f2d600',
            colorStyle: 'stripe',
        });
        const b = emptyData({
            ...legacyBoard(),
            icon: 'code',
            color: '#eb5a46',
            colorStyle: 'tint',
        });

        const preview = previewMerge(a, b);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'board-field:board:color',
            'board-field:board:colorStyle',
            'board-field:board:icon',
        ]);

        const imported = mergeWithChoices(a, b, decision(preview.conflicts, 'import')).merged.boards
            .board;
        expect({
            icon: imported.icon,
            color: imported.color,
            colorStyle: imported.colorStyle,
        }).toEqual({ icon: 'code', color: '#eb5a46', colorStyle: 'tint' });

        const local = mergeWithChoices(a, b, decision(preview.conflicts, 'local')).merged.boards
            .board;
        expect({
            icon: local.icon,
            color: local.color,
            colorStyle: local.colorStyle,
        }).toEqual({ icon: 'read', color: '#f2d600', colorStyle: 'stripe' });
    });

    it('can clear a mark by choosing the side that has none', () => {
        const marked = emptyData({
            ...legacyBoard(),
            name: 'board',
            description: '',
        });
        const plain = emptyData(legacyBoard());
        marked.boards.board.icon = 'read';
        marked.boards.board.color = '#f2d600';
        marked.boards.board.colorStyle = 'tint';

        const preview = previewMerge(marked, plain);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'board-field:board:color',
            'board-field:board:colorStyle',
            'board-field:board:icon',
        ]);
        const cleared = mergeWithChoices(marked, plain, decision(preview.conflicts, 'import'))
            .merged.boards.board;
        expect('icon' in cleared).toBe(false);
        expect('color' in cleared).toBe(false);
        expect('colorStyle' in cleared).toBe(false);
    });

    it('asks for card marks as conflicts and keeps the selected side', () => {
        const a = emptyData();
        a.cards.c = {
            ...cardWith(),
            icon: 'read',
            color: '#f2d600',
            colorStyle: 'stripe',
        };
        const b = emptyData();
        b.cards.c = {
            ...cardWith(),
            icon: 'code',
            color: '#eb5a46',
            colorStyle: 'tint',
        };

        const preview = previewMerge(a, b);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'card-field:c:color',
            'card-field:c:colorStyle',
            'card-field:c:icon',
        ]);

        const imported = mergeWithChoices(a, b, decision(preview.conflicts, 'import')).merged.cards
            .c;
        expect({
            icon: imported.icon,
            color: imported.color,
            colorStyle: imported.colorStyle,
        }).toEqual({ icon: 'code', color: '#eb5a46', colorStyle: 'tint' });

        const local = mergeWithChoices(a, b, decision(preview.conflicts, 'local')).merged.cards.c;
        expect({
            icon: local.icon,
            color: local.color,
            colorStyle: local.colorStyle,
        }).toEqual({ icon: 'read', color: '#f2d600', colorStyle: 'stripe' });
    });

    it('can clear a card mark by choosing the side that has none', () => {
        const marked = emptyData();
        marked.cards.c = {
            ...cardWith(),
            icon: 'read',
            color: '#f2d600',
            colorStyle: 'tint',
        };
        const plain = emptyData();
        plain.cards.c = cardWith();

        const preview = previewMerge(marked, plain);
        expect(preview.conflicts.map((conflict) => conflict.id).sort()).toEqual([
            'card-field:c:color',
            'card-field:c:colorStyle',
            'card-field:c:icon',
        ]);
        const cleared = mergeWithChoices(marked, plain, decision(preview.conflicts, 'import'))
            .merged.cards.c;
        expect('icon' in cleared).toBe(false);
        expect('color' in cleared).toBe(false);
        expect('colorStyle' in cleared).toBe(false);
    });

    // Regression: the old merger re-homed cards from move records and reported
    // them as repaired; merges must leave local-only cards where they are.
    it('does not auto-rehome cards from move rows anymore', () => {
        const card: Card = {
            _id: 'c',
            title: 'c',
            content: '',
            sessionIds: [],
            spentTimeInHour: { estimated: 0, actual: 0 },
            icon: 'read',
            color: '#0079bf',
            colorStyle: 'border',
        };
        const base: SourceData = {
            boards: {
                board: { ...legacyBoard(), lists: ['l1'] },
            },
            cards: { c: card },
            lists: { l1: { _id: 'l1', title: 'Todo', cards: ['c'] } },
            move: [{ cardId: 'c', fromListId: 'l1', toListId: 'gone', time: 1 }],
            records: [],
        };
        const other: SourceData = {
            ...emptyData(),
            lists: { l1: { _id: 'l1', title: 'Todo', cards: [] } },
        };

        // The imported file no longer has the card entity: a local-only entity
        // is kept, not treated as a placement conflict or auto-rehomed.
        const preview = previewMerge(base, other);
        expect(preview.conflicts).toEqual([]);
        const kept = mergeWithChoices(base, other, {});
        expect(kept.rehomed).toEqual([]);
        expect(kept.merged.lists.l1.cards).toEqual(['c']);
        expect(kept.merged.cards.c).toMatchObject({
            icon: 'read',
            color: '#0079bf',
            colorStyle: 'border',
        });
    });
});
