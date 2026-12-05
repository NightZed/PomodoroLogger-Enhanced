import * as React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { UnassignedPanel } from './UnassignedPanel';
import { feedback } from '../../feedback';

jest.mock('../../feedback', () => ({
    ...jest.requireActual('../../feedback'),
    feedback: { confirm: jest.fn(), toast: jest.fn(), notice: jest.fn(), alert: jest.fn() },
}));

// Both pickers are connected dialogs; the panel's job is what it hands them
// and what it does with the pick, which is what these stand in for.
jest.mock('../CardPicker', () => ({
    CardPicker: ({ open, boardId, onPick }: any) =>
        open ? (
            <>
                {boardId === 'b2' ? (
                    <button onClick={() => onPick('c2')}>Pick Card Two</button>
                ) : (
                    <button onClick={() => onPick('c1')}>Pick Card One</button>
                )}
                <button onClick={() => onPick(undefined)}>Pick no card</button>
            </>
        ) : null,
}));

jest.mock('../ProjectPicker', () => ({
    ProjectPicker: ({ open, onPick }: any) =>
        open ? (
            <>
                <button onClick={() => onPick('b2')}>Pick Project B</button>
                <button onClick={() => onPick(undefined)}>Pick no project</button>
            </>
        ) : null,
}));

// The dot is an SVG whose click target carries no accessible name; replacing
// it keeps the test on the panel's wiring (load the row, hand it to the
// overlay) instead of reaching for a circle element.
jest.mock('../../Timer/PomodoroNumView', () => ({
    PomodoroNumView: ({ pomodoros, chooseRecord }: any) => (
        <button onClick={() => chooseRecord(pomodoros[0])}>Sankey {pomodoros[0]._id}</button>
    ),
}));

const cards = {
    c1: {
        _id: 'c1',
        title: 'Card One',
        content: '',
        sessionIds: [],
        spentTimeInHour: { estimated: 0, actual: 0 },
    },
    c2: {
        _id: 'c2',
        title: 'Card Two',
        content: '',
        sessionIds: [],
        spentTimeInHour: { estimated: 0, actual: 0 },
    },
};

const summary = (id: string, hour: number) => ({
    _id: id,
    startTime: new Date(2026, 10, 11, hour, 0).getTime(),
    spentTimeInHour: 0.5,
    appCount: 3,
    boardId: 'b1',
});

const onSaved = jest.fn();
const applyEdits = jest.fn();
const applySessionEdits = jest.fn();
const chooseRecord = jest.fn();

const boards = {
    b1: { _id: 'b1', name: 'Project A' },
    b2: { _id: 'b2', name: 'Project B' },
};

const renderPanel = (
    rows = [summary('s1', 9), summary('s2', 10)],
    total = rows.length,
    over: {
        onClose?: () => void;
        loadRecord?: jest.Mock;
        hasMore?: boolean;
        loading?: boolean;
        failed?: boolean;
        onLoadMore?: jest.Mock;
    } = {}
) => {
    const loadRecord =
        over.loadRecord ??
        jest.fn().mockResolvedValue({ _id: 's1', startTime: Date.now(), apps: {} });
    const view = render(
        <UnassignedPanel
            boardId="b1"
            boardName="Project A"
            open
            onClose={over.onClose ?? jest.fn()}
            rows={rows}
            total={total}
            hasMore={over.hasMore ?? false}
            loading={over.loading ?? false}
            failed={over.failed ?? false}
            loadingMore={false}
            onLoadMore={over.onLoadMore ?? jest.fn()}
            onSaved={onSaved}
            applyEdits={applyEdits}
            cards={cards}
            boards={boards as any}
            loadRecord={loadRecord}
            chooseRecord={chooseRecord}
        />
    );
    return { ...view, loadRecord };
};

/** Runs the last confirm dialog's OK action, so the transaction fires. */
const acceptConfirm = async () => {
    const options = (feedback.confirm as jest.Mock).mock.calls[0][0];
    await act(async () => {
        await options.onOk();
    });
};

const save = async (view: ReturnType<typeof render>): Promise<void> => {
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    await acceptConfirm();
};

beforeEach(() => {
    jest.clearAllMocks();
    applySessionEdits.mockResolvedValue({
        deleted: [],
        sessions: [{ _id: 's1', boardId: 'b1' }],
        updatedCards: { c1: { ...cards.c1, sessionIds: ['s1'] } },
        updatedBoards: {},
    });
    (window as any).api = { ...(window as any).api, applySessionEdits };
});

afterEach(cleanup);

describe('UnassignedPanel', () => {
    it('lists each session with its year, day, time and length', () => {
        const view = renderPanel();

        expect(view.getByText('2026-11-11 09:00')).toBeTruthy();
        expect(view.getByText('2026-11-11 10:00')).toBeTruthy();
        expect(view.getAllByText('0.50h')).toHaveLength(2);
        expect(view.getAllByRole('button', { name: 'No card' })).toHaveLength(2);
    });

    it('sends a project change with the save and drops the card', async () => {
        const view = renderPanel();

        // Give the row a card first: a card cannot follow the session to
        // another board, so the project change has to drop it again.
        fireEvent.click(view.getAllByRole('button', { name: 'No card' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Pick Card One' }));

        fireEvent.click(view.getAllByRole('button', { name: 'Project A' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Pick Project B' }));

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([{ _id: 's1', boardId: 'b2' }]);
    });

    // Regression: the batch card picker used to open on `props.boardId`, so
    // moving the selection to another project first offered cards of the old
    // board -- and the transaction rejected "a card of another board".
    it('assigns a batch to a card of the project picked in the draft', async () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('checkbox')[0]);
        fireEvent.click(view.getAllByRole('checkbox')[1]);
        fireEvent.click(view.getByRole('button', { name: 'Set project' }));
        fireEvent.click(view.getByRole('button', { name: 'Pick Project B' }));

        fireEvent.click(view.getByRole('button', { name: 'Set card' }));
        fireEvent.click(view.getByRole('button', { name: 'Pick Card Two' }));

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([
            { _id: 's1', boardId: 'b2', cardId: 'c2' },
            { _id: 's2', boardId: 'b2', cardId: 'c2' },
        ]);
    });

    it('asks for a project first when a row has none', () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('button', { name: 'Project A' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Pick no project' }));

        fireEvent.click(view.getAllByRole('button', { name: 'No card' })[0]);

        expect(view.getByRole('button', { name: 'Pick Project B' })).toBeTruthy();
        expect(view.queryByRole('button', { name: 'Pick Card One' })).toBeNull();
    });

    it('assigns the selected sessions to one card on save', async () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('checkbox')[0]);
        fireEvent.click(view.getByRole('button', { name: 'Set card' }));
        fireEvent.click(view.getByRole('button', { name: 'Pick Card One' }));

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([{ _id: 's1', cardId: 'c1' }]);
        expect(applyEdits).toHaveBeenCalledWith(
            expect.objectContaining({
                updatedCards: expect.objectContaining({
                    c1: expect.objectContaining({ sessionIds: ['s1'] }),
                }),
            })
        );
        expect(feedback.toast).toHaveBeenCalledWith({
            kind: 'success',
            content: 'Session records updated',
        });
    });

    it('closes after a save', async () => {
        const onClose = jest.fn();
        const view = renderPanel(undefined, 2, { onClose });

        fireEvent.click(view.getAllByRole('button', { name: 'No card' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Pick Card One' }));

        await save(view);

        expect(onClose).toHaveBeenCalled();
        expect(onSaved).toHaveBeenCalled();
    });

    it('loads another page from the end of the list', () => {
        const onLoadMore = jest.fn();
        const view = renderPanel([summary('s1', 9)], 250, { hasMore: true, onLoadMore });

        fireEvent.click(view.getByRole('button', { name: 'Load more (249 left)' }));

        expect(onLoadMore).toHaveBeenCalled();
    });

    // Regression: the empty text used to show while the first page was still
    // in flight, then vanish -- the same flash the card dialog had.
    it('waits for the first page before showing the empty text', () => {
        const loading = renderPanel([], 0, { loading: true });
        expect(loading.queryByText('Nothing is waiting for a card')).toBeNull();
        expect(loading.getByText('Loading sessions…')).toBeTruthy();

        loading.unmount();
        const empty = renderPanel([], 0, { loading: false });
        expect(empty.getByText('Nothing is waiting for a card')).toBeTruthy();
    });

    it('uses the shared discard copy when closing with pending edits', () => {
        const onClose = jest.fn();
        const view = renderPanel(undefined, 2, { onClose });

        fireEvent.click(view.getAllByRole('button', { name: 'Delete' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Cancel' }));

        expect(onClose).not.toHaveBeenCalled();
        expect(feedback.confirm).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Discard unsaved changes?' })
        );
    });

    it('opens the Sankey overlay with the full record of the clicked row', async () => {
        const record = {
            _id: 's1',
            startTime: new Date(2026, 10, 11, 9, 0).getTime(),
            apps: {},
            stayTimeInSecond: [],
            switchActivities: [],
        };
        const loadRecord = jest.fn().mockResolvedValue(record);
        const view = renderPanel(undefined, 2, { loadRecord });

        await act(async () => {
            fireEvent.click(view.getByRole('button', { name: 'Sankey s1' }));
        });

        // The list row is only a summary, so the record has to be read back.
        expect(loadRecord).toHaveBeenCalledWith('s1');
        expect(chooseRecord).toHaveBeenCalledWith(record);
    });

    // Regression: an id that no longer resolves used to leave the click with
    // no visible effect at all, which reads as "the dot is broken".
    it('reports a record that cannot be loaded', async () => {
        const loadRecord = jest.fn().mockResolvedValue(undefined);
        const view = renderPanel(undefined, 2, { loadRecord });

        await act(async () => {
            fireEvent.click(view.getByRole('button', { name: 'Sankey s1' }));
        });

        expect(chooseRecord).not.toHaveBeenCalled();
        // A lost record is persistent news (the row keeps naming it), so it is
        // a notice, not a receipt that disappears in two seconds.
        expect(feedback.notice).toHaveBeenCalled();
        const notice = (feedback.notice as jest.Mock).mock.calls[0][0];
        expect(notice).toMatchObject({ kind: 'error', title: 'Data was not saved' });
        const { container } = render(<div>{notice.description}</div>);
        expect(container.textContent).toContain('That session could not be loaded');
    });

    it('says the first page failed instead of pretending nothing is waiting', () => {
        const view = renderPanel([], 0, { failed: true });

        expect(view.getByText('Could not load the unassigned sessions')).toBeTruthy();
        expect(view.queryByText('Nothing is waiting for a card')).toBeNull();
    });

    it('drops a deleted row from the selection', () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('checkbox')[0]);
        expect(view.getByText('1 selected')).toBeTruthy();

        fireEvent.click(view.getAllByRole('button', { name: 'Delete' })[0]);

        expect(view.getByText('0 selected')).toBeTruthy();
    });

    it('shows the empty state when nothing is unassigned', () => {
        const view = renderPanel([], 0);

        expect(view.getByText('Nothing is waiting for a card')).toBeTruthy();
    });
});
