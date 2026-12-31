import React from 'react';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
    KanbanHarness,
    mockKanbanLayout,
    mockUnassignedSessions,
    openBoard,
    renderKanban,
    resetKanbanLayout,
} from './Kanban.testSupport';

// Accessible-name role queries over the board page and its antd dialogs are
// slow in jsdom (roughly 15-20 s per full interaction locally, about twice on
// CI). Keep the global 30 s default for ordinary tests and give this suite room.
jest.setTimeout(90_000);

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

describe('Kanban board form', () => {
    beforeAll(mockKanbanLayout);
    afterAll(resetKanbanLayout);
    beforeEach(mockUnassignedSessions);

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        jest.clearAllTimers();
        jest.restoreAllMocks();
    });

    it('opens the empty board form and cancels it', async () => {
        renderKanban();

        fireEvent.click(screen.getByRole('button', { name: 'Create a new board' }));

        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Create a new board')).toBeTruthy();
        expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('');

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('creates a board and closes the form', async () => {
        const { actions } = renderKanban();

        fireEvent.click(screen.getByRole('button', { name: 'Create a new board' }));
        await screen.findByRole('dialog');

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New Board' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create' }));

        await waitFor(() =>
            expect(actions.addBoard).toHaveBeenCalledWith(expect.any(String), 'New Board', '')
        );
        expect(actions.addBoard.mock.calls[0][0]).toMatch(/^[\w-]+$/);

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    // Regression: the page memo whitelist dropped external palette changes, so
    // an open editor kept showing the old palette after reset/import.
    it('shows a palette change made outside the editor', async () => {
        const view = openBoard();
        fireEvent.click(screen.getByRole('button', { name: 'Edit board' }));
        await screen.findByRole('dialog');
        fireEvent.click(screen.getByRole('button', { name: 'Board mark' }));
        await screen.findByRole('button', { name: 'Use color #61bd4f' });

        const palette = ['#112233', null, null, null, null, null];
        view.rerender(
            <KanbanHarness
                props={{ ...view.props, boardColorPalette: palette }}
                store={view.store}
            />
        );

        expect(await screen.findByRole('button', { name: 'Use color #112233' })).toBeTruthy();
    });

    it('creates a board with the icon, color and style chosen in the mark panel', async () => {
        const { actions } = renderKanban();

        fireEvent.click(screen.getByRole('button', { name: 'Create a new board' }));
        await screen.findByRole('dialog');

        fireEvent.click(screen.getByRole('button', { name: 'Board mark' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Reading' }));
        fireEvent.click(screen.getByRole('button', { name: 'Use color #f2d600' }));
        fireEvent.click(screen.getByRole('button', { name: 'Left stripe' }));
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Marked' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create' }));

        await waitFor(() =>
            expect(actions.addBoard).toHaveBeenCalledWith(expect.any(String), 'Marked', '', {
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'stripe',
            })
        );
    });

    it('edits and deletes the chosen board through the settings form', async () => {
        const { actions } = openBoard();

        fireEvent.click(screen.getByRole('button', { name: 'Edit board' }));
        await screen.findByRole('dialog');

        const name = screen.getByLabelText('Name') as HTMLInputElement;
        expect(name.value).toBe('Board One');

        // The description is a real textarea now: editing it has to reach the
        // save action, which is what removing the null stand-in bought.
        const description = screen.getByRole('textbox', { name: 'Description' });
        expect((description as HTMLTextAreaElement).value).toBe('New desc');
        fireEvent.change(description, { target: { value: 'Edited desc' } });

        fireEvent.change(name, { target: { value: 'New Board' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(actions.editBoard).toHaveBeenCalledWith('b1', 'New Board', 'Edited desc', false)
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

        fireEvent.click(screen.getByRole('button', { name: 'Edit board' }));
        await screen.findByRole('dialog');

        fireEvent.click(screen.getByRole('button', { name: /Delete/ }));

        // The delete goes through the real feedback confirm.
        const titles = await screen.findAllByText('Delete board "Board One"?');
        expect(titles.length).toBeGreaterThan(0);
        fireEvent.click(screen.getAllByRole('button', { name: 'OK' })[0]);

        await waitFor(() => expect(actions.deleteBoard).toHaveBeenCalledWith('b1'));
    });
});
