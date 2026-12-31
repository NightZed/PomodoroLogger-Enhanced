import { actions, cardReducer, CardsState } from './action';
import { uid } from '../../../../utils/uid';
import { AsyncDB } from '../../../../utils/dbHelper';
import dbs from '../../../dbs';
import { Dispatch } from 'redux';
import { CardLabel } from '../type';

const db = new AsyncDB(dbs.cardsDB);

describe("Cards' actions", () => {
    // Clear the table the actions touch by removing documents from the in-memory
    // shared repository directly. The old reset (unlink the db file +
    // `refreshDbs()`) never actually worked: it reloaded the handles, while this
    // file's AsyncDB and the worker facade behind `workers.dbWorkers.cardsDB`
    // captured the ORIGINAL repositories at import. Worse, deleting the file out
    // from under the open connection intermittently wedged the database under
    // parallel workers, and every later op burned the full 30s timeout
    // (whole-suite hangs). In-place clearing gives the same per-test isolation
    // with no file churn.
    beforeEach(async () => {
        await db.remove({}, { multi: true });
    });

    it('creates a card', async () => {
        const _id = uid();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc')(dispatch);
        expectExcept(
            dispatch.mock.calls[0][0].payload,
            {
                _id,
                title: 'abc',
                content: '',
            },
            ['createdTime']
        );

        const card = await db.findOne({ _id });
        expect(card).not.toBeFalsy();
        expect(card.title).toBe('abc');
    });

    it('removes a card', async () => {
        const _id = uid();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(dispatch);
        await actions.deleteCard(_id, '')(dispatch);
        // The delete now goes through the cascade command; the reducer applies
        // its result in one `applyKanbanDeletion` action.
        const last = dispatch.mock.calls[dispatch.mock.calls.length - 1][0];
        expect(last.type).toBe('[Kanban]APPLY_DELETION');
        expect(last.payload.cards).toEqual([_id]);

        const card = await db.findOne({ _id });
        expect(card).toBeFalsy();
    });

    it('renames a card', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(_d);
        await actions.renameCard(_id, 'newName')(dispatch);
        expect(dispatch.mock.calls[0][0]).toStrictEqual({
            type: '[Card]RENAME',
            payload: {
                _id,
                title: 'newName',
            },
        });

        const card = await db.findOne({ _id });
        expect(card).not.toBeFalsy();
        expect(card.title).toBe('newName');
    });

    function expectExcept(actual: any, expected: any, except: string[]) {
        for (const param of except) {
            expected[param] = undefined;
            actual[param] = undefined;
        }

        expect(actual).toEqual(expected);
    }

    it('loads cards from the database', async () => {
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard('a', 'a', 'abc', '')(_d);
        await actions.addCard('b', 'b', 'abc', '')(_d);
        await actions.addCard('c', 'c', 'abc', '')(_d);
        await actions.fetchCards()(dispatch);
        expect(dispatch.mock.calls[0][0].type).toBe('[Card]SET_CARDS');
        expectExcept(
            dispatch.mock.calls[0][0].payload.a,
            {
                _id: 'a',
                title: 'abc',
                content: '',
                sessionIds: [],
                spentTimeInHour: {
                    estimated: 0,
                    actual: 0,
                },
            },
            ['createdTime']
        );
        expectExcept(
            dispatch.mock.calls[0][0].payload.b,
            {
                _id: 'b',
                title: 'abc',
                content: '',
                sessionIds: [],
                spentTimeInHour: {
                    estimated: 0,
                    actual: 0,
                },
            },
            ['createdTime']
        );
        expectExcept(
            dispatch.mock.calls[0][0].payload.c,
            {
                _id: 'c',
                title: 'abc',
                content: '',
                sessionIds: [],
                spentTimeInHour: {
                    estimated: 0,
                    actual: 0,
                },
            },
            ['createdTime']
        );
    });

    it('sets labels on a card', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(_d);
        const labels: CardLabel[] = [
            { name: 'bug', color: '#eb5a46' },
            { name: 'feature', color: '#61bd4f' },
        ];
        await actions.setLabels(_id, labels)(dispatch);
        expect(dispatch.mock.calls[0][0]).toStrictEqual({
            type: '[Card]SET_LABELS',
            payload: {
                _id,
                labels,
            },
        });

        const card = await db.findOne({ _id });
        expect(card).not.toBeFalsy();
        expect(card.labels).toStrictEqual(labels);
    });

    it('set labels to empty removes labels', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(_d);
        await actions.setLabels(_id, [{ name: 'a', color: '#61bd4f' }])(dispatch);
        await actions.setLabels(_id, [])(dispatch);

        const card = await db.findOne({ _id });
        expect(card.labels).toStrictEqual([]);
    });

    it('applies add, field edits, labels and delete to the card state', async () => {
        const _id = uid();
        let state: CardsState = {};
        // @ts-ignore
        const dispatch: Dispatch = (action: any) => {
            state = cardReducer(state, action);
        };

        await actions.addCard(_id, 'list', '0')(dispatch);
        expect(state[_id].title).toBe('0');
        await actions.setEstimatedTime(_id, 110)(dispatch);
        await actions.setContent(_id, '8888')(dispatch);
        await actions.renameCard(_id, 'title')(dispatch);
        await actions.setLabels(_id, [{ name: 'l', color: '#61bd4f' }])(dispatch);
        expect(state[_id].title).toBe('title');
        expect(state[_id].content).toBe('8888');
        expect(state[_id].labels).toStrictEqual([{ name: 'l', color: '#61bd4f' }]);
        expect(state[_id].spentTimeInHour.estimated).toBe(110);
        await actions.addActualTime(_id, 90)(dispatch);
        expect(state[_id].spentTimeInHour.actual).toBe(90);
        await actions.deleteCard(_id, 'list')(dispatch);
        expect(state[_id]).toBeUndefined();
    });

    it('sets completed time', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(_d);
        await actions.setCompletedTime(_id, 1234)(dispatch);
        expect(dispatch.mock.calls[0][0]).toStrictEqual({
            type: '[Card]SET_COMPLETED_TIME',
            payload: {
                _id,
                completedTime: 1234,
            },
        });

        const card = await db.findOne({ _id });
        expect(card.completedTime).toBe(1234);
    });

    it('clears completed time', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc', '')(_d);
        await actions.setCompletedTime(_id, 1234)(dispatch);
        await actions.setCompletedTime(_id, undefined)(dispatch);

        const card = await db.findOne({ _id });
        expect(card.completedTime).toBeUndefined();
    });

    it('drops completedTime from the state when cleared', async () => {
        const _id = uid();
        let state: CardsState = {};
        // @ts-ignore
        const dispatch: Dispatch = (action: any) => {
            state = cardReducer(state, action);
        };

        await actions.addCard(_id, 'list', '0')(dispatch);
        await actions.setCompletedTime(_id, 1000)(dispatch);
        expect(state[_id].completedTime).toBe(1000);
        await actions.setCompletedTime(_id, undefined)(dispatch);
        // the key must be dropped, not left behind as an undefined value
        expect('completedTime' in state[_id]).toBe(false);
    });

    it('sets, clears and normalizes a card mark', async () => {
        const _id = uid();
        const _d = jest.fn();
        const dispatch = jest.fn();
        await actions.addCard(_id, '', 'abc')(_d);

        await actions.setCardMark(_id, {
            icon: 'read',
            color: '#F2D600',
            colorStyle: 'tint',
        })(dispatch);
        expect(dispatch.mock.calls[0][0]).toStrictEqual({
            type: '[Card]SET_MARK',
            payload: {
                _id,
                mark: { icon: 'read', color: '#f2d600', colorStyle: 'tint' },
            },
        });
        let card = await db.findOne({ _id });
        expect(card).toMatchObject({ icon: 'read', color: '#f2d600', colorStyle: 'tint' });

        await actions.setCardMark(_id, { icon: 'read', colorStyle: 'tint' })(dispatch);
        card = await db.findOne({ _id });
        expect(card.icon).toBe('read');
        expect(card).not.toHaveProperty('color');
        expect(card.colorStyle).toBe('tint');

        await actions.setCardMark(_id, { icon: 'read', color: '#f2d600' })(dispatch);
        card = await db.findOne({ _id });
        expect(card.icon).toBe('read');
        expect(card.color).toBe('#f2d600');
        expect(card).not.toHaveProperty('colorStyle');

        await actions.setCardMark(_id, { color: '#f2d600', colorStyle: 'tint' })(dispatch);
        card = await db.findOne({ _id });
        expect(card).not.toHaveProperty('icon');
        expect(card.color).toBe('#f2d600');
        expect(card.colorStyle).toBe('tint');

        await actions.setCardMark(_id, {
            icon: 'not-an-icon',
            color: '#f2d600',
            colorStyle: 'tint',
        } as any)(dispatch);
        card = await db.findOne({ _id });
        expect(card).not.toHaveProperty('icon');
        expect(card.color).toBe('#f2d600');
        expect(card.colorStyle).toBe('tint');

        await actions.setCardMark(_id, {
            icon: 'read',
            color: '#abc',
            colorStyle: 'none' as any,
        })(dispatch);
        card = await db.findOne({ _id });
        expect(card.icon).toBe('read');
        expect(card).not.toHaveProperty('color');
        expect(card).not.toHaveProperty('colorStyle');

        await actions.setCardMark(_id, {})(dispatch);
        card = await db.findOne({ _id });
        expect(card).not.toHaveProperty('icon');
        expect(card).not.toHaveProperty('color');
        expect(card).not.toHaveProperty('colorStyle');
    });

    it('adds a card with a valid mark and drops invalid mark values independently', async () => {
        const _id = uid();
        const _d = jest.fn();
        await actions.addCard(_id, '', 'abc', '', {
            icon: 'read',
            color: '#61BD4F',
            colorStyle: 'stripe',
        })(_d);
        const card = await db.findOne({ _id });
        expect(card).toMatchObject({ icon: 'read', color: '#61bd4f', colorStyle: 'stripe' });

        const colorOnlyId = uid();
        await actions.addCard(colorOnlyId, '', 'def', '', {
            color: '#61BD4F',
            colorStyle: 'tint',
        })(_d);
        const colorOnly = await db.findOne({ _id: colorOnlyId });
        expect(colorOnly).not.toHaveProperty('icon');
        expect(colorOnly).toMatchObject({ color: '#61bd4f', colorStyle: 'tint' });

        const invalidId = uid();
        await actions.addCard(invalidId, '', 'ghi', '', {
            icon: 'not-an-icon',
            color: '#zzzzzz',
            colorStyle: 'glow' as any,
        })(_d);
        const invalid = await db.findOne({ _id: invalidId });
        expect(invalid).not.toHaveProperty('icon');
        expect(invalid).not.toHaveProperty('color');
        expect(invalid).not.toHaveProperty('colorStyle');

        const mixedId = uid();
        await actions.addCard(mixedId, '', 'jkl', '', {
            icon: 'not-an-icon',
            color: '#61BD4F',
            colorStyle: 'tint',
        })(_d);
        // Regression: an unknown icon must not discard the valid colour/style.
        const mixed = await db.findOne({ _id: mixedId });
        expect(mixed).not.toHaveProperty('icon');
        expect(mixed).toMatchObject({ color: '#61bd4f', colorStyle: 'tint' });
    });

    it('keeps the card state in sync when the mark changes or clears', async () => {
        const _id = uid();
        let state: CardsState = {};
        // @ts-ignore
        const dispatch: Dispatch = (action: any) => {
            state = cardReducer(state, action);
        };

        await actions.addCard(_id, 'list', '0')(dispatch);
        await actions.setCardMark(_id, {
            icon: 'code',
            color: '#61bd4f',
            colorStyle: 'border',
        })(dispatch);
        expect(state[_id]).toMatchObject({
            icon: 'code',
            color: '#61bd4f',
            colorStyle: 'border',
        });

        await actions.setCardMark(_id, { color: '#61bd4f', colorStyle: 'border' })(dispatch);
        expect('icon' in state[_id]).toBe(false);
        expect(state[_id].color).toBe('#61bd4f');
        expect(state[_id].colorStyle).toBe('border');

        await actions.setCardMark(_id, { icon: 'code' })(dispatch);
        expect(state[_id].icon).toBe('code');
        expect('color' in state[_id]).toBe(false);
        expect('colorStyle' in state[_id]).toBe(false);

        await actions.setCardMark(_id, {})(dispatch);
        expect('icon' in state[_id]).toBe(false);
    });

    it('degrades invalid stored marks when loading cards without cleaning the database', async () => {
        await db.insert({
            _id: 'bad',
            title: 'bad',
            content: '',
            sessionIds: [],
            spentTimeInHour: { estimated: 0, actual: 0 },
            icon: 'not-an-icon',
            color: '#f2d600',
            colorStyle: 'tint',
        } as any);
        await db.insert({
            _id: 'partial',
            title: 'partial',
            content: '',
            sessionIds: [],
            spentTimeInHour: { estimated: 0, actual: 0 },
            icon: 'read',
            color: 'not-a-color',
            colorStyle: 'glow',
        } as any);

        const dispatch = jest.fn();
        await actions.fetchCards()(dispatch);
        const loaded = dispatch.mock.calls[0][0].payload;
        // Regression: loading used to drop the whole mark when the icon was invalid.
        expect(loaded.bad).not.toHaveProperty('icon');
        expect(loaded.bad).toMatchObject({ color: '#f2d600', colorStyle: 'tint' });
        expect(loaded.partial).toMatchObject({ icon: 'read' });
        expect(loaded.partial).not.toHaveProperty('color');
        expect(loaded.partial).not.toHaveProperty('colorStyle');

        expect((await db.findOne({ _id: 'bad' })).icon).toBe('not-an-icon');
    });
});
