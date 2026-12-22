import type { SourceData } from '../dataMerger';
import { mergeWithChoices, previewMerge } from '../dataMerger';
import type { Card, KanbanBoard, List, MoveInfo } from '../../../renderer/components/Kanban/type';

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

describe('merge conflict choices', () => {
    // Regression: the old move-chain validator dropped a branch move when two
    // sides moved the same card from the same list; placement is a user choice.
    it('asks the user where a card that exists on both sides belongs', () => {
        const local = data({
            boards: { b: board('b', ['l1', 'l2']) },
            lists: {
                l1: list('l1', { title: 'Todo', cards: ['c'] }),
                l2: list('l2', { title: 'Doing', cards: [] }),
            },
            cards: { c: card('c', { title: 'Write spec' }) },
        });
        const imported = data({
            boards: { b: board('b', ['l1', 'l2']) },
            lists: {
                l1: list('l1', { title: 'Todo', cards: [] }),
                l2: list('l2', { title: 'Doing', cards: ['c'] }),
            },
            cards: { c: card('c', { title: 'Write spec' }) },
            move: [{ cardId: 'c', fromListId: 'l1', toListId: 'l2', time: 10 } as MoveInfo],
        });

        const preview = previewMerge(local, imported);
        expect(preview.conflicts).toEqual([
            expect.objectContaining({
                id: 'card-position:c',
                kind: 'card-position',
                entityId: 'c',
                board: 'b',
            }),
        ]);

        const stayLocal = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'local')
        ).merged;
        expect(stayLocal.lists.l1.cards).toEqual(['c']);
        expect(stayLocal.lists.l2.cards).toEqual([]);

        const moveWithImport = mergeWithChoices(
            local,
            imported,
            decision(preview.conflicts, 'import')
        ).merged;
        expect(moveWithImport.lists.l1.cards).toEqual([]);
        expect(moveWithImport.lists.l2.cards).toEqual(['c']);
    });
});
