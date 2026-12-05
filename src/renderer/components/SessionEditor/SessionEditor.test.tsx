import * as React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { SessionEditor } from './SessionEditor';
import type { SessionSummary } from '../../../shared/sessionEdits';

jest.mock('../feedback', () => ({
    feedback: { confirm: jest.fn(), toast: jest.fn(), notice: jest.fn(), alert: jest.fn() },
}));

// The pickers are connected dialogs and not what these tests are about.
jest.mock('../Kanban/CardPicker', () => ({ CardPicker: () => null }));
jest.mock('../Kanban/ProjectPicker', () => ({ ProjectPicker: () => null }));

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
it('appends a loaded page without dropping the draft', () => {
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

it('reads a full record only when the Sankey overlay is opened', async () => {
    const loadRecord = jest.fn().mockResolvedValue({ _id: 's1', startTime: 1, apps: {} });
    const chooseRecord = jest.fn();
    const view = renderEditor([session('s1', 1)], { loadRecord, chooseRecord });

    const dot = view
        .getAllByRole('img')
        .find((element) => element.querySelector('circle') !== null)!;
    // The first circle is the mask's cut-out inside <defs>; the clickable one
    // is the last.
    const circles = dot.querySelectorAll('circle');
    fireEvent.click(circles[circles.length - 1]);

    await waitFor(() => expect(chooseRecord).toHaveBeenCalled());
    expect(loadRecord).toHaveBeenCalledWith('s1');
});
