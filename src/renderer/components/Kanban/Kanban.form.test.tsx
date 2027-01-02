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

    const openMarkPanel = async (dialog: HTMLElement) => {
        fireEvent.click(within(dialog).getByRole('button', { name: 'Board mark' }));
        // The mark panel is the popover's own dialog, portalled next to the
        // modal; look it up by its accessible name within the popup tree.
        return await screen.findByRole('dialog', { name: 'Board mark' });
    };

    it('opens the empty board form and cancels it', async () => {
        const { getByRole } = renderKanban();

        fireEvent.click(getByRole('button', { name: 'Create a new board' }));

        const dialog = await screen.findByRole('dialog', { name: 'Create a new board' });
        expect(within(dialog).getByText('Create a new board')).toBeTruthy();
        expect((within(dialog).getByLabelText('Name') as HTMLInputElement).value).toBe('');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('creates a board and closes the form', async () => {
        const { actions, getByRole } = renderKanban();

        fireEvent.click(getByRole('button', { name: 'Create a new board' }));
        const dialog = await screen.findByRole('dialog', { name: 'Create a new board' });

        fireEvent.change(within(dialog).getByLabelText('Name'), {
            target: { value: 'New Board' },
        });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

        await waitFor(() =>
            expect(actions.addBoard).toHaveBeenCalledWith(expect.any(String), 'New Board', '')
        );
        expect(actions.addBoard.mock.calls[0][0]).toMatch(/^[\w-]+$/);

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    // Regression: the page memo whitelist dropped external palette changes, so
    // an open editor kept showing the old palette after reset/import. The
    // panel's initial rendering is covered by the mark-panel tests; this
    // page-level case only checks that an external palette change reaches the
    // open panel.
    it('shows a palette change made outside the editor', async () => {
        const view = openBoard();
        const header = view.getByRole('group', { name: 'Board One' });
        fireEvent.click(within(header).getByRole('button', { name: 'Edit board' }));
        const dialog = await screen.findByRole('dialog', { name: 'Edit' });
        const panel = await openMarkPanel(dialog);

        const palette = ['#112233', null, null, null, null, null];
        view.rerender(
            <KanbanHarness
                props={{ ...view.props, boardColorPalette: palette }}
                store={view.store}
            />
        );

        expect(
            await within(panel).findByRole('button', { name: 'Use color #112233' })
        ).toBeTruthy();
    });

    it('creates a board with the icon, color and style chosen in the mark panel', async () => {
        const { actions, getByRole } = renderKanban();

        fireEvent.click(getByRole('button', { name: 'Create a new board' }));
        const dialog = await screen.findByRole('dialog', { name: 'Create a new board' });
        const name = within(dialog).getByLabelText('Name');
        const createButton = within(dialog).getByRole('button', { name: 'Create' });
        const panel = await openMarkPanel(dialog);

        // One role query for all three choices; they come back in panel order
        // (icons, colours, styles) instead of walking every panel button three
        // times.
        const choices = within(panel).getAllByRole('button', {
            name: /^(Reading|Use color #f2d600|Left stripe)$/,
        });
        expect(choices).toHaveLength(3);
        for (const choice of choices) {
            fireEvent.click(choice);
        }
        fireEvent.change(name, { target: { value: 'Marked' } });
        fireEvent.click(createButton);

        await waitFor(() =>
            expect(actions.addBoard).toHaveBeenCalledWith(expect.any(String), 'Marked', '', {
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'stripe',
            })
        );
    });

    it('edits the chosen board through the settings form', async () => {
        const { actions, getByRole } = openBoard();
        const header = getByRole('group', { name: 'Board One' });

        fireEvent.click(within(header).getByRole('button', { name: 'Edit board' }));
        const dialog = await screen.findByRole('dialog', { name: 'Edit' });

        const name = within(dialog).getByLabelText('Name') as HTMLInputElement;
        expect(name.value).toBe('Board One');

        // The description is a real textarea now: editing it has to reach the
        // save action, which is what removing the null stand-in bought.
        const description = within(dialog).getByRole('textbox', { name: 'Description' });
        expect((description as HTMLTextAreaElement).value).toBe('New desc');
        fireEvent.change(description, { target: { value: 'Edited desc' } });

        fireEvent.change(name, { target: { value: 'New Board' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

        await waitFor(() =>
            expect(actions.editBoard).toHaveBeenCalledWith('b1', 'New Board', 'Edited desc', false)
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('deletes the chosen board after confirming', async () => {
        const { actions, getByRole } = openBoard();
        const header = getByRole('group', { name: 'Board One' });

        fireEvent.click(within(header).getByRole('button', { name: 'Edit board' }));
        const dialog = await screen.findByRole('dialog', { name: 'Edit' });

        fireEvent.click(within(dialog).getByRole('button', { name: /Delete/ }));

        // The delete goes through the real feedback confirm. Both modals are
        // open at once and antd reuses the same generated title id, so the
        // confirm is located among the dialog roles by its visible title.
        const confirm = (await screen.findAllByRole('dialog')).find(
            (candidate) => within(candidate).queryAllByText('Delete board "Board One"?').length > 0
        );
        expect(confirm).toBeTruthy();
        fireEvent.click(within(confirm!).getByRole('button', { name: 'OK' }));

        await waitFor(() => expect(actions.deleteBoard).toHaveBeenCalledWith('b1'));
    });
});
