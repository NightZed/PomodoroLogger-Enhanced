import * as React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { UnassignedPanel } from './UnassignedPanel';
import { dialogTitled, renderSessionDialog } from '../../SessionEditor/SessionEditor.testSupport';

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

/** The pickers read the tree through `connect`; the panel names cards by prop. */
const storeTree = {
    boards: {
        b1: { _id: 'b1', name: 'Project A', lists: ['l1'], createdTime: 1 },
        b2: { _id: 'b2', name: 'Project B', lists: ['l2'], createdTime: 2 },
    } as any,
    lists: {
        l1: { _id: 'l1', title: 'Todo', cards: ['c1'] },
        l2: { _id: 'l2', title: 'Doing', cards: ['c2'] },
    } as any,
    cards: cards as any,
};

const boards = storeTree.boards;

const summary = (id: string, hour: number) => ({
    _id: id,
    startTime: new Date(2026, 10, 11, hour, 0).getTime(),
    spentTimeInHour: 0.5,
    efficiency: 1,
    boardId: 'b1',
});

const applyEdits = jest.fn();
let applySessionEdits: jest.SpyInstance;
const chooseRecord = jest.fn();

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
    const view = renderSessionDialog(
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
            applyEdits={applyEdits}
            cards={cards as any}
            boards={boards}
            loadRecord={loadRecord}
            chooseRecord={chooseRecord}
        />,
        storeTree
    );
    return { ...view, loadRecord };
};

/** Picks a board in the open project picker. */
const pickProject = async (name: string): Promise<void> => {
    await screen.findByText('Choose a project');
    fireEvent.click(within(dialogTitled('Choose a project')).getByRole('option', { name }));
};

/** Picks a card in the open card picker. */
const pickCard = async (name: string): Promise<void> => {
    await screen.findByText(/Choose a card/);
    fireEvent.click(within(dialogTitled(/Choose a card/)).getByRole('option', { name }));
};

/** Clicks Save and accepts the confirmation dialog the user would see. */
const save = async (view: ReturnType<typeof render>): Promise<void> => {
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    await screen.findAllByText('Apply these changes?');
    await act(async () => {
        fireEvent.click(
            within(dialogTitled('Apply these changes?')).getByRole('button', { name: 'OK' })
        );
    });
};

beforeEach(() => {
    jest.clearAllMocks();
    applySessionEdits = jest.spyOn(window.api as any, 'applySessionEdits').mockResolvedValue({
        deleted: [],
        sessions: [{ _id: 's1', boardId: 'b1' }],
        updatedCards: { c1: { ...cards.c1, sessionIds: ['s1'] } },
        updatedBoards: {},
    });
});

afterEach(() => {
    applySessionEdits.mockRestore();
    cleanup();
});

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
        await pickCard('Card One');

        fireEvent.click(view.getAllByRole('button', { name: 'Project A' })[0]);
        await pickProject('Project B');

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
        await pickProject('Project B');

        fireEvent.click(view.getByRole('button', { name: 'Set card' }));
        await pickCard('Card Two');

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([
            { _id: 's1', boardId: 'b2', cardId: 'c2' },
            { _id: 's2', boardId: 'b2', cardId: 'c2' },
        ]);
    });

    it('assigns the selected sessions to one card on save', async () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('checkbox')[0]);
        fireEvent.click(view.getByRole('button', { name: 'Set card' }));
        await pickCard('Card One');

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([{ _id: 's1', cardId: 'c1' }]);
        expect(applyEdits).toHaveBeenCalledWith(
            expect.objectContaining({
                updatedCards: expect.objectContaining({
                    c1: expect.objectContaining({ sessionIds: ['s1'] }),
                }),
            })
        );
        expect(view.getByText('Pomodoros updated')).toBeTruthy();
    });

    it('closes after a save', async () => {
        const onClose = jest.fn();
        const view = renderPanel(undefined, 2, { onClose });

        fireEvent.click(view.getAllByRole('button', { name: 'No card' })[0]);
        await pickCard('Card One');

        await save(view);

        expect(onClose).toHaveBeenCalled();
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
        expect(loading.queryByText('No pomodoros are waiting for a card')).toBeNull();
        expect(loading.getByText('Loading pomodoros…')).toBeTruthy();

        loading.unmount();
        const empty = renderPanel([], 0, { loading: false });
        expect(empty.getByText('No pomodoros are waiting for a card')).toBeTruthy();
    });

    it('uses the shared discard copy when closing with pending edits', async () => {
        const onClose = jest.fn();
        const view = renderPanel(undefined, 2, { onClose });

        fireEvent.click(view.getAllByRole('button', { name: 'Delete' })[0]);
        fireEvent.click(view.getByRole('button', { name: 'Cancel' }));

        await screen.findAllByText('Discard unsaved changes?');
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(
            within(dialogTitled('Discard unsaved changes?')).getByRole('button', { name: 'Cancel' })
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
            fireEvent.click(view.getByRole('img', { name: /^2026-11-11 09:00/ }));
        });

        // The list row is only a summary, so the record has to be read back.
        expect(loadRecord).toHaveBeenCalledWith('s1');
        expect(chooseRecord).toHaveBeenCalledWith(record);
    });

    it('says the first page failed instead of pretending nothing is waiting', () => {
        const view = renderPanel([], 0, { failed: true });

        expect(view.getByText('Could not load the unassigned pomodoros')).toBeTruthy();
        expect(view.queryByText('No pomodoros are waiting for a card')).toBeNull();
    });

    it('drops a deleted row from the selection', () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('checkbox')[0]);
        expect(view.getByText('1 pomodoro selected')).toBeTruthy();

        fireEvent.click(view.getAllByRole('button', { name: 'Delete' })[0]);

        expect(view.getByText('0 pomodoros selected')).toBeTruthy();
    });

    it('shows the empty state when nothing is unassigned', () => {
        const view = renderPanel([], 0);

        expect(view.getByText('No pomodoros are waiting for a card')).toBeTruthy();
    });
});
