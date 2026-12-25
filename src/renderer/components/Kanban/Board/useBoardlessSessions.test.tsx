import React from 'react';
import { act, render } from '@testing-library/react';
import { DBs, loadDBs, runInTransaction } from '../../../../main/db';
import { useBoardlessSessions } from './useBoardlessSessions';

const repo = (name: 'sessionDB' | 'cardsDB' | 'kanbanDB') =>
    (DBs as any)[name] as {
        insert: (doc: any) => Promise<unknown>;
        clearSync: () => void;
    };

/** Renders what the overview's button and dialog read. */
const Probe = ({ enabled, revision }: { enabled: boolean; revision: number }) => {
    const { total, failed, loading } = useBoardlessSessions(revision, enabled);
    return <span>{loading ? 'loading' : failed ? `failed:${total}` : total}</span>;
};

const clearAll = () => {
    runInTransaction(() => {
        repo('sessionDB').clearSync();
        repo('cardsDB').clearSync();
        repo('kanbanDB').clearSync();
    });
};

const addSession = (id: string, startTime: number, boardId?: string) =>
    repo('sessionDB').insert([{ _id: id, startTime, spentTimeInHour: 0.5, boardId }]);

beforeAll(() => loadDBs(['sessionDB', 'cardsDB', 'kanbanDB']));
beforeEach(clearAll);
afterEach(() => jest.restoreAllMocks());
afterAll(clearAll);

// The hook gates both the query and the rendered total on `enabled`; only the
// rendered half is observable from the page, so assert that instead of spying
// on the IPC call.
it('keeps the count at zero while a board is open', async () => {
    await addSession('p1', 1);

    const view = render(<Probe enabled={false} revision={0} />);
    await act(async () => undefined);

    expect(view.getByText('0')).toBeTruthy();
});

it('counts sessions with no board or with a board that is gone', async () => {
    await repo('kanbanDB').insert([{ _id: 'b1', name: 'B1' }]);
    await addSession('p1', 1);
    await addSession('p2', 2, 'gone');
    await addSession('p3', 3, 'b1');

    const view = render(<Probe enabled revision={0} />);

    expect(await view.findByText('2')).toBeTruthy();
});

// Regression: a session edit gives these rows a board, and no card-tree
// slice tells the overview -- the read only ran on mount before.
it('re-reads when the revision changes', async () => {
    const view = render(<Probe enabled revision={0} />);
    expect(await view.findByText('0')).toBeTruthy();

    await addSession('p1', 1);
    view.rerender(<Probe enabled revision={1} />);

    expect(await view.findByText('1')).toBeTruthy();
});

it('drops the list as soon as a board opens', async () => {
    await addSession('p1', 1);
    const view = render(<Probe enabled revision={0} />);
    expect(await view.findByText('1')).toBeTruthy();

    view.rerender(<Probe enabled={false} revision={0} />);

    // The gate is read during render, so the stale page cannot survive even
    // one frame after `enabled` flips.
    expect(view.getByText('0')).toBeTruthy();
});

it('reports a failed first page instead of loading forever', async () => {
    jest.spyOn(window.api as any, 'listBoardlessSessions').mockRejectedValue(new Error('boom'));

    const view = render(<Probe enabled revision={0} />);

    expect(await view.findByText('failed:0')).toBeTruthy();
});
