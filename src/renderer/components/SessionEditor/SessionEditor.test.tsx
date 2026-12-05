import * as React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { SessionEditor } from './SessionEditor';
import type { SessionSummary } from '../../../shared/sessionEdits';

jest.mock('../feedback', () => ({
    ...jest.requireActual('../feedback'),
    feedback: { confirm: jest.fn(), toast: jest.fn(), notice: jest.fn(), alert: jest.fn() },
}));

// The pickers are connected dialogs and not what these tests are about.
jest.mock('../Kanban/CardPicker', () => ({ CardPicker: () => null }));
jest.mock('../Kanban/ProjectPicker', () => ({ ProjectPicker: () => null }));

// The dot is an SVG whose click target carries no accessible name; replacing it
// keeps the test on the editor's wiring (which record it loads) instead of
// reaching for a circle element.
jest.mock('../Timer/PomodoroNumView', () => ({
    PomodoroNumView: ({ pomodoros, chooseRecord }: any) => (
        <button onClick={() => chooseRecord(pomodoros[0])}>Sankey {pomodoros[0]._id}</button>
    ),
}));

const boards = {
    b1: { _id: 'b1', name: 'Project A' },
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

const session = (id: string, startTime: number): SessionSummary => ({
    _id: id,
    startTime,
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
    const view = render(<SessionEditor {...props} />);
    return { ...view, props };
};

afterEach(cleanup);

// Regression: a "load more" page used to rebuild the draft from scratch, which
// silently dropped checks, card picks and deletion marks made on earlier rows.
it('keeps the draft when another page is appended', () => {
    const view = renderEditor([session('s1', 1)], { hasMore: true, remaining: 1 });

    fireEvent.click(view.getAllByRole('checkbox')[0]);
    expect((view.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(true);

    view.rerender(
        <SessionEditor
            {...view.props}
            sessions={[session('s1', 1), session('s2', 2)]}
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
    const view = renderEditor([session('s1', 1)], { listKey: 'card-a' });
    expect(view.getByRole('button', { name: 'Sankey s1' })).toBeTruthy();

    view.rerender(<SessionEditor {...view.props} sessions={[session('s2', 2)]} listKey="card-b" />);

    expect(view.queryByRole('button', { name: 'Sankey s1' })).toBeNull();
    expect(view.getByRole('button', { name: 'Sankey s2' })).toBeTruthy();
});

it('hides the filter switch when the list is already scoped to one card', () => {
    const scoped = renderEditor([session('s1', 1)], { showFilters: false });
    expect(scoped.queryByText('All')).toBeNull();
    scoped.unmount();

    const day = renderEditor([session('s1', 1)]);
    expect(day.getByText('All')).toBeTruthy();
});

// Regression: opening the card dialog showed "no sessions yet" while the first
// page was still in flight, then it vanished.
it('waits for the first page before showing the empty text', () => {
    const loading = renderEditor([], { initialLoading: true, emptyLabel: 'No sessions yet' });
    expect(loading.getByText('Loading sessions…')).toBeTruthy();
    expect(loading.queryByText('No sessions yet')).toBeNull();

    loading.rerender(
        <SessionEditor
            {...loading.props}
            sessions={[]}
            initialLoading={false}
            emptyLabel="No sessions yet"
        />
    );
    expect(loading.getByText('No sessions yet')).toBeTruthy();
});

it('reads a full record when a row opens the Sankey overlay', async () => {
    const loadRecord = jest.fn().mockResolvedValue({ _id: 's1', startTime: 1, apps: {} });
    const chooseRecord = jest.fn();
    const view = renderEditor([session('s1', 1)], { loadRecord, chooseRecord });

    fireEvent.click(view.getByRole('button', { name: 'Sankey s1' }));

    await waitFor(() =>
        expect(chooseRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }))
    );
    expect(loadRecord).toHaveBeenCalledWith('s1');
});
