import * as React from 'react';
import { act, render } from '@testing-library/react';
import { DBs, loadDBs, runInTransaction } from '../../../../main/db';
import { useCardSessions, CARD_SESSIONS_PAGE_SIZE } from './useCardSessions';

const repo = (name: 'sessionDB' | 'cardsDB') =>
    (DBs as any)[name] as {
        insert: (doc: any[]) => Promise<unknown>;
        clearSync: () => void;
    };

const clearAll = () => {
    runInTransaction(() => {
        repo('sessionDB').clearSync();
        repo('cardsDB').clearSync();
    });
};

/** Exposes the hook's current state to the test. */
let latest: ReturnType<typeof useCardSessions>;
const Probe = ({ cardId, open }: { cardId: string; open: boolean }) => {
    latest = useCardSessions(cardId, open);
    return <span>{latest.rows.length}</span>;
};

const seed = async (count: number) => {
    const sessions = Array.from({ length: count }, (_, index) => ({
        _id: `s${index}`,
        startTime: index,
        spentTimeInHour: 0.5,
        boardId: 'b1',
    }));
    await repo('sessionDB').insert(sessions);
    await repo('cardsDB').insert([
        {
            _id: 'c1',
            title: 'Card',
            content: '',
            sessionIds: sessions.map((session) => session._id),
            spentTimeInHour: { estimated: 0, actual: 0 },
        },
    ]);
};

beforeAll(() => loadDBs());
beforeEach(clearAll);
afterEach(() => jest.restoreAllMocks());
afterAll(clearAll);

it('loads the card sessions a page at a time', async () => {
    await seed(150);

    const view = render(<Probe cardId="c1" open />);
    expect(await view.findByText(String(CARD_SESSIONS_PAGE_SIZE))).toBeTruthy();
    expect(latest.total).toBe(150);
    expect(latest.hasMore).toBe(true);

    await act(async () => {
        await latest.loadMore();
    });

    expect(await view.findByText('150')).toBeTruthy();
    expect(latest.hasMore).toBe(false);
});

// Regression: the hook used to keep the previous card's list when the dialog
// closed, so opening another card showed (and let the user edit) its sessions.
it('does not show the previous card list after switching cards', async () => {
    await seed(3);

    const view = render(<Probe cardId="c1" open />);
    expect(await view.findByText('3')).toBeTruthy();

    view.rerender(<Probe cardId="c2" open />);

    expect(await view.findByText('0')).toBeTruthy();
});

it('clears the list when the dialog closes', async () => {
    await seed(3);

    const view = render(<Probe cardId="c1" open />);
    expect(await view.findByText('3')).toBeTruthy();

    view.rerender(<Probe cardId="c1" open={false} />);

    expect(await view.findByText('0')).toBeTruthy();
});

// Regression: the first page used to leave `loading` true forever when the
// query failed, so the dialog spun instead of saying the read had failed.
it('reports a failed first page instead of loading forever', async () => {
    jest.spyOn(window.api as any, 'listCardSessions').mockRejectedValue(new Error('boom'));

    render(<Probe cardId="c1" open />);
    await act(async () => undefined);

    expect(latest.loading).toBe(false);
    expect(latest.failed).toBe(true);
});
