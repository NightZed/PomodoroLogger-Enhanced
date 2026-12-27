import * as React from 'react';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { SessionEditor } from './SessionEditor';
import { renderSessionDialog } from './SessionEditor.testSupport';
import type { SessionSummary } from '../../../shared/sessionEdits';

const boards = {
    b1: { _id: 'b1', name: 'Board A', lists: ['l1'], createdTime: 1 },
} as any;

const lists = {
    l1: { _id: 'l1', title: 'Todo', cards: ['c1'] },
} as any;

const cards = {
    c1: {
        _id: 'c1',
        title: 'Card One',
        content: '',
        sessionIds: ['s1'],
        spentTimeInHour: { estimated: 0, actual: 0 },
    },
} as any;

/** A fixed local time, so the dot's accessible name is stable on any machine. */
const at = (hour: number): number => new Date(2026, 10, 11, hour, 0).getTime();

const session = (id: string, hour: number): SessionSummary => ({
    _id: id,
    startTime: at(hour),
    spentTimeInHour: 0.5,
    boardId: 'b1',
});

const renderEditor = (sessions: SessionSummary[], over: any = {}) => {
    const props = {
        open: true,
        title: 'Pomodoros',
        sessions,
        boards,
        cards,
        applyEdits: jest.fn(),
        chooseRecord: jest.fn(),
        onClose: jest.fn(),
        onSaved: jest.fn(),
        ...over,
    };
    const view = renderSessionDialog(<SessionEditor {...props} />, { boards, lists, cards });
    return { ...view, props };
};

afterEach(cleanup);

// Regression: a "load more" page used to rebuild the draft from scratch, which
// silently dropped checks, card picks and deletion marks made on earlier rows.
it('keeps the draft when another page is appended', () => {
    const view = renderEditor([session('s1', 9)], { hasMore: true, remaining: 1 });

    fireEvent.click(view.getAllByRole('checkbox')[0]);
    expect((view.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(true);

    view.rerender(
        <SessionEditor
            {...view.props}
            sessions={[session('s1', 9), session('s2', 10)]}
            hasMore={false}
        />
    );

    const rows = view.getAllByRole('checkbox');
    expect(rows).toHaveLength(2);
    expect((rows[0] as HTMLInputElement).checked).toBe(true);
    expect(view.queryByRole('button', { name: /Load more/ })).toBeNull();
});

// Regression: rows were stored in local state and only appended to, so opening
// another card kept the previous card's sessions in the list where they could
// be edited or deleted.
it('drops the previous rows when the list is replaced', () => {
    const view = renderEditor([session('s1', 9)], { listKey: 'card-a' });
    expect(view.getByRole('button', { name: '09:00' })).toBeTruthy();

    view.rerender(
        <SessionEditor {...view.props} sessions={[session('s2', 10)]} listKey="card-b" />
    );

    expect(view.queryByRole('button', { name: '09:00' })).toBeNull();
    expect(view.getByRole('button', { name: '10:00' })).toBeTruthy();
});

it('hides the filter switch when the list is already scoped to one card', () => {
    const scoped = renderEditor([session('s1', 9)], { showFilters: false });
    expect(scoped.queryByText('All')).toBeNull();
    scoped.unmount();

    const day = renderEditor([session('s1', 9)]);
    expect(day.getByText('All')).toBeTruthy();
});

// Regression: opening the card dialog showed "no sessions yet" while the first
// page was still in flight, then it vanished.
it('waits for the first page before showing the empty text', () => {
    const loading = renderEditor([], { initialLoading: true, emptyLabel: 'No pomodoros yet' });
    expect(loading.getByText('Loading pomodoros…')).toBeTruthy();
    expect(loading.queryByText('No pomodoros yet')).toBeNull();

    loading.rerender(
        <SessionEditor
            {...loading.props}
            sessions={[]}
            initialLoading={false}
            emptyLabel="No pomodoros yet"
        />
    );
    expect(loading.getByText('No pomodoros yet')).toBeTruthy();
});

it('reads a full record when a row opens the Sankey overlay', async () => {
    const loadRecord = jest.fn().mockResolvedValue({
        _id: 's1',
        startTime: at(9),
        apps: {},
    });
    const chooseRecord = jest.fn();
    const view = renderEditor([session('s1', 9)], { loadRecord, chooseRecord });

    fireEvent.click(view.getByRole('button', { name: '09:00' }));

    await waitFor(() =>
        expect(chooseRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }))
    );
    expect(loadRecord).toHaveBeenCalledWith('s1');
});

// Regression: an id that no longer resolves used to leave the click with no
// visible effect at all, which reads as "the dot is broken".
it('reports a record that cannot be loaded', async () => {
    const loadRecord = jest.fn().mockResolvedValue(undefined);
    const chooseRecord = jest.fn();
    const view = renderEditor([session('s1', 9)], { loadRecord, chooseRecord });

    fireEvent.click(view.getByRole('button', { name: '09:00' }));

    // A lost record is persistent news (the row keeps naming it), so it is a
    // notice rather than a receipt that disappears in two seconds.
    expect(await view.findByText('That pomodoro could not be loaded')).toBeTruthy();
    expect(chooseRecord).not.toHaveBeenCalled();
});

// A card belongs to a board: without a board there is nothing to pick a card
// from, so the card cell opens the board picker instead of an empty one.
it('asks for a board first when a row has none', async () => {
    // `s9` is counted by no card, so the card cell is the "No card" link.
    const view = renderEditor([{ ...session('s9', 9), boardId: undefined }]);

    fireEvent.click(view.getByRole('button', { name: 'No card' }));

    await view.findByText('Choose a board');
    // The card picker never opened: without a board there are no cards to offer.
    expect(view.queryByText(/Choose a card/)).toBeNull();
});
