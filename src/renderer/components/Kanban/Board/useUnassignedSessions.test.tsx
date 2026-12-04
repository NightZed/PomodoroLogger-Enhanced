import React from 'react';
import { render } from '@testing-library/react';
import { DBs, loadDBs, runInTransaction } from '../../../../main/db';
import { useUnassignedSessions } from './useUnassignedSessions';

const repo = (name: 'sessionDB' | 'cardsDB') =>
    (DBs as any)[name] as {
        insert: (doc: any[]) => Promise<unknown>;
        clearSync: () => void;
    };

/** Renders the hook's total, which is what the board header shows. */
const Probe = ({ boardId, revision }: { boardId: string; revision: number }) => {
    const { total } = useUnassignedSessions(boardId, revision);
    return <span>{total}</span>;
};

const clearAll = () => {
    runInTransaction(() => {
        repo('sessionDB').clearSync();
        repo('cardsDB').clearSync();
    });
};

const addSession = (id: string, startTime: number) =>
    repo('sessionDB').insert([{ _id: id, startTime, spentTimeInHour: 0.5, boardId: 'b1' }]);

beforeAll(() => loadDBs());
beforeEach(clearAll);
afterAll(clearAll);

// Regression: deleting a card gives its sessions back to the unassigned list,
// but the header kept the old number until the panel was opened or the board
// was re-entered -- the read only ran when `boardId` changed.
it('re-reads the count when the revision changes', async () => {
    await addSession('s1', 1);

    const view = render(<Probe boardId="b1" revision={0} />);
    expect(await view.findByText('1')).toBeTruthy();

    await addSession('s2', 2);
    view.rerender(<Probe boardId="b1" revision={1} />);

    expect(await view.findByText('2')).toBeTruthy();
});
