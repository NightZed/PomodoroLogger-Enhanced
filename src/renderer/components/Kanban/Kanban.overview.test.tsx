import React from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import {
    board,
    mockKanbanLayout,
    mockUnassignedSessions,
    renderKanban,
    resetKanbanLayout,
} from './Kanban.testSupport';

// Same boundary as the page tests (see Kanban.test.tsx): dnd needs a real
// layout to measure.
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

describe('Kanban overview header', () => {
    beforeAll(mockKanbanLayout);
    afterAll(resetKanbanLayout);
    beforeEach(mockUnassignedSessions);

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        jest.clearAllTimers();
        jest.restoreAllMocks();
    });

    it('switches between the grid and the table, and between visible and hidden boards', () => {
        const hidden = { ...board, _id: 'b2', name: 'Board Two', hidden: true };
        renderKanban({ boards: { b1: board, b2: hidden } });

        expect(screen.queryByRole('table')).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: 'Table' }));
        expect(screen.getByRole('table')).toBeTruthy();
        fireEvent.click(screen.getByRole('radio', { name: 'Board' }));
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.getByText('Board One')).toBeTruthy();

        // Regression: the icon-only segments got their name from the icon itself
        // ("eye", "appstore") until each label carried an explicit aria-label, so
        // the control was unusable without sight.
        expect(screen.queryByText('Board Two')).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: 'Hidden (1)' }));
        expect(screen.getByText('Board Two')).toBeTruthy();

        fireEvent.click(screen.getByRole('radio', { name: 'Active' }));
        expect(screen.getByText('Board One')).toBeTruthy();
    });

    it('keeps the hidden segment usable when nothing is hidden', () => {
        renderKanban();

        fireEvent.click(screen.getByRole('radio', { name: 'Hidden (0)' }));

        expect(screen.getByText('No hidden boards')).toBeTruthy();
    });

    it('opens the boardless session list from the overview', async () => {
        // The shared mock keeps the query pending; this case needs the empty
        // page to land so the dialog can leave its loading state.
        jest.spyOn(window.api as any, 'listBoardlessSessions').mockResolvedValue({
            total: 0,
            sessions: [],
        });
        renderKanban();

        fireEvent.click(screen.getByRole('button', { name: 'Pomodoros without a board (0)' }));

        expect(await screen.findByText('No pomodoros are missing a board')).toBeTruthy();
    });
});

describe('Kanban board marks', () => {
    beforeAll(mockKanbanLayout);
    afterAll(resetKanbanLayout);
    beforeEach(mockUnassignedSessions);

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        jest.clearAllTimers();
        jest.restoreAllMocks();
    });

    const markedBoard = {
        ...board,
        icon: 'read',
        color: '#f2d600',
        colorStyle: 'tint',
    };

    it('shows the board icon in the overview table without styling the row', () => {
        renderKanban({ boards: { b1: markedBoard } });

        fireEvent.click(screen.getByRole('radio', { name: 'Table' }));
        const table = screen.getByRole('table');

        expect(table.querySelector('td span[aria-hidden="true"] svg')).not.toBeNull();
        expect(
            (table.querySelector('td span[aria-hidden="true"]') as HTMLElement).style.color
        ).toBe('rgb(158, 139, 0)');
        const firstCell = table.querySelector('tbody td') as HTMLElement;
        expect(firstCell.style.backgroundColor).toBe('');
        expect(firstCell.style.boxShadow).toBe('');
    });

    it('shows the board icon in the board page header without styling the header', () => {
        const { container } = renderKanban({
            boards: { b1: markedBoard },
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
        });

        const header = container.querySelector('h1')?.parentElement as HTMLElement;
        expect(header.querySelector('h1 span[aria-hidden="true"] svg')).not.toBeNull();
        expect(
            (header.querySelector('h1 span[aria-hidden="true"]') as HTMLElement).style.color
        ).toBe('rgb(158, 139, 0)');
        expect(header.style.backgroundColor).toBe('');
        expect(header.style.boxShadow).toBe('');
    });
});
