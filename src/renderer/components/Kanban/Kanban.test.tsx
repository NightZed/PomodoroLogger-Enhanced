import React from 'react';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import {
    KanbanHarness,
    makeStore,
    mockKanbanLayout,
    mockUnassignedSessions,
    openBoard,
    renderKanban,
    resetKanbanLayout,
} from './Kanban.testSupport';
import { dragActivity } from './dragActivity';

// dnd is the one boundary these tests still stand in for: the real library
// needs a layout to measure. Board, lists, cards, the overview, the editor,
// the search bar and the feedback layer all run for real below.
jest.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({ children }: any) => <div>{children}</div>,
    Droppable: ({ children }: any) =>
        children(
            {
                innerRef: () => undefined,
                droppableProps: {},
                placeholder: null,
            },
            { isDraggingOver: false }
        ),
    Draggable: ({ children }: any) =>
        children(
            { innerRef: () => undefined, draggableProps: {}, dragHandleProps: {} },
            { isDragging: false }
        ),
}));

// rc-textarea measures a hidden textarea to size itself; jsdom has no line
// metrics, so the real one writes `height: NaN` during the board editor's
// force-rendered first paint. The description field is not what these tests
// are about, and BoardEditor.test.tsx stubs it for the same reason.
jest.mock('antd/lib/input/TextArea', () => ({ __esModule: true, default: () => null }));

describe('Kanban page', () => {
    beforeAll(mockKanbanLayout);
    afterAll(resetKanbanLayout);
    beforeEach(mockUnassignedSessions);

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        dragActivity.dragging = false;
        jest.clearAllTimers();
        jest.restoreAllMocks();
    });

    it('fetches boards, shows the overview and toggles its sort direction', () => {
        const { actions } = renderKanban();

        // What the page dispatches is its contract; the number of times it
        // re-reads is not.
        expect(actions.fetchBoards).toHaveBeenCalled();
        expect(screen.getByText('Kanban Boards Overview')).toBeTruthy();
        expect(screen.getByText('Board One')).toBeTruthy();
        // The overview card's creation time now hangs off an icon instead of
        // the word "Created:", so the word itself must not be expected there.
        expect(screen.getByRole('img', { name: 'Created' })).toBeTruthy();
        expect(screen.queryByText(/Created:/)).toBeNull();
        // The board view is not rendered until a board is chosen.
        expect(screen.queryByRole('heading', { name: 'Todo' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Ascending' }));
        expect(actions.setSortDirection).toHaveBeenCalledWith('desc');
    });

    it('shows the chosen board and starts focusing', async () => {
        const { actions, timerManager } = openBoard();

        expect(screen.getByRole('heading', { name: 'Todo' })).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Doing' })).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Done' })).toBeTruthy();
        // The board header still spells out "Created:", while the card face
        // has replaced that word with an icon. Assert both, so the header
        // alone cannot make this line pass if the card loses its timestamp.
        expect(screen.getByText(/Created:/)).toBeTruthy();
        expect(screen.getAllByRole('img', { name: 'Created' }).length).toBeGreaterThan(0);
        expect(screen.getByRole('button', { name: 'Search' })).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Start' }));
        expect(actions.focusOn).toHaveBeenCalledWith('b1');
        expect(timerManager.start).toHaveBeenCalledWith('b1');
        expect(await screen.findByText('Start Focusing')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(actions.setChosenBoardId).toHaveBeenCalledWith(undefined);
    });

    // Regression: the header button used to be disabled at 0, so a board with
    // no waiting sessions could not open the panel at all.
    it('opens the unassigned panel even when the count is 0', async () => {
        // The shared mock keeps the query pending, which leaves the panel on
        // its loading state forever; this case needs the empty page to land.
        jest.spyOn(window.api as any, 'listUnassignedSessions').mockResolvedValue({
            total: 0,
            sessions: [],
        });
        openBoard();

        const trigger = screen.getByRole('button', { name: 'Unassigned pomodoros (0)' });
        expect((trigger as HTMLButtonElement).disabled).toBe(false);

        fireEvent.click(trigger);

        expect(await screen.findByText('No pomodoros are waiting for a card')).toBeTruthy();
    });

    it('pauses a running focus session', async () => {
        const paused = renderKanban({
            minimize: true,
            kanban: {
                chosenBoardId: 'b1',
                configuringBoardId: undefined,
                sortedBy: 'recent',
                sortDirection: 'asc',
                searchReg: undefined,
                searchRegex: false,
                unassignedRevision: 0,
            },
            isFocusingOnChosenBoard: true,
            isTimerRunning: true,
        });

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(paused.timerManager.pause).toHaveBeenCalled();
        expect(await screen.findByText('Paused')).toBeTruthy();
    });

    it('drops a drag lost to a page switch and rebuilds the board', () => {
        dragActivity.dragging = true;
        const { props, rerender } = openBoard();
        const store = makeStore(props.boards, props.kanban, true);

        rerender(<KanbanHarness props={{ ...props, currentTab: 'timer' }} store={store} />);

        expect(dragActivity.dragging).toBe(false);

        rerender(<KanbanHarness props={{ ...props, currentTab: 'kanban' }} store={store} />);

        // The rebuilt board is usable: the lists are back.
        expect(screen.getByRole('heading', { name: 'Todo' })).toBeTruthy();
    });

    // Regression: the board editor is force-rendered, and its seed only wrote
    // values. antd keeps validation errors separately, so an empty-name error
    // from the previous visit stayed on screen when the editor was opened
    // again (for the same board, another one, or a new board).
    it('clears the empty-name error when the board editor reopens', async () => {
        renderKanban();

        fireEvent.click(screen.getByRole('button', { name: 'Create a new board' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Create' }));
        });
        await waitFor(() =>
            expect(screen.getByText('Please input the name of board!')).toBeTruthy()
        );

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        fireEvent.click(screen.getByRole('button', { name: 'Create a new board' }));

        await waitFor(() =>
            expect(screen.queryByText('Please input the name of board!')).toBeNull()
        );
    });
});
