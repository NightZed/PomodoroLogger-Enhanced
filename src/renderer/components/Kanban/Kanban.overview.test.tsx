import React from 'react';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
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

    // Regression: colours stay on the icon in the table; the row gets no fill.
    it('shows the board icon in the overview table without styling the row', async () => {
        renderKanban({ boards: { b1: markedBoard } });

        fireEvent.click(screen.getByRole('radio', { name: 'Table' }));
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        const row = screen.getByRole('row', { name: /Board One/ });
        const firstCell = within(row).getAllByRole('cell')[0];
        const icon = within(firstCell).getByRole('img', { name: 'read', hidden: true });
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.bg)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.bg)).toBeLessThanOrEqual(7);
        expect(firstCell.style.backgroundColor).toBe('');
        expect(firstCell.style.boxShadow).toBe('');
    });

    // Regression: the board page header only shows the icon, never a filled style.
    it('shows the board icon in the board page header without styling the header', () => {
        renderKanban({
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

        const header = screen.getByRole('group', { name: 'Board One' });
        const icon = within(header).getByRole('img', { name: 'read', hidden: true });
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.bg)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.bg)).toBeLessThanOrEqual(7);
        expect(header.style.backgroundColor).toBe('');
        expect(header.style.boxShadow).toBe('');
    });
});
