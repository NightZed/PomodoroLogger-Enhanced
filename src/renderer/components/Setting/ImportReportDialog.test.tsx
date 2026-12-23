import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ImportReportDialog } from './ImportReportDialog';
import type { ImportSummary } from '../../../shared/dataTransfer/importSummary';

const summary = (
    over: Partial<ImportSummary['counts']> = {},
    unassignedBoards: ImportSummary['unassignedBoards'] = []
): ImportSummary => ({
    counts: {
        cardsOutsideLists: 0,
        deadMoves: 0,
        danglingSessions: 0,
        unassigned: 0,
        boardless: 0,
        invalidBoard: 0,
        rehomed: 0,
        ...over,
    },
    unassignedBoards,
});

const renderDialog = (value: ImportSummary, operation: 'import' | 'merge' = 'import') => {
    const onClose = jest.fn();
    const onOpenLogDir = jest.fn();
    const onCheckData = jest.fn();
    render(
        <ImportReportDialog
            open
            operation={operation}
            summary={value}
            onClose={onClose}
            onOpenLogDir={onOpenLogDir}
            onCheckData={onCheckData}
        />
    );
    return { onClose, onOpenLogDir, onCheckData };
};

describe('ImportReportDialog', () => {
    it('shows every result row in its group, including zeros', () => {
        renderDialog(
            summary(
                {
                    cardsOutsideLists: 12,
                    deadMoves: 2,
                    danglingSessions: 3,
                    unassigned: 5,
                    boardless: 6,
                    invalidBoard: 1,
                    rehomed: 7,
                },
                [
                    { boardId: 'b1', boardName: 'Work', count: 2 },
                    { boardId: 'b2', boardName: 'Study', count: 3 },
                ]
            )
        );

        expect(screen.getByText('Cards not in any list: 12')).toBeTruthy();
        expect(screen.getByText('Move records pointing to missing cards: 2')).toBeTruthy();
        expect(screen.getByText('Cards referencing missing pomodoros: 3')).toBeTruthy();
        expect(screen.getByText('Pomodoros without a board: 6')).toBeTruthy();
        expect(screen.getByText('Unassigned pomodoros:')).toBeTruthy();
        const boardList = screen.getByRole('list');
        expect(
            within(boardList)
                .getAllByRole('listitem')
                .map((item) => item.textContent)
        ).toEqual(['Work: 2', 'Study: 3']);
        expect(screen.getByText('Cards put back automatically: 7')).toBeTruthy();

        // The invalid-board row belongs to the data check, after the other
        // structural problems; "Other status" only reports automatic results.
        const content = screen.getByRole('dialog', { name: 'Import complete' }).textContent ?? '';
        const dangling = content.indexOf('Cards referencing missing pomodoros: 3');
        const invalid = content.indexOf('Pomodoros on a card with an invalid board: 1');
        const loose = content.indexOf('Loose pomodoros — manage them on the Kanban page');
        const other = content.indexOf('Other status');
        expect(dangling).toBeGreaterThanOrEqual(0);
        expect(invalid).toBeGreaterThan(dangling);
        expect(invalid).toBeLessThan(loose);
        expect(content.slice(other)).not.toContain('invalid board');
    });

    it('keeps zero rows visible and shows only the requested title', () => {
        renderDialog(summary(), 'merge');

        expect(screen.getByRole('dialog', { name: 'Merge complete' })).toBeTruthy();
        expect(screen.queryByRole('dialog', { name: 'Import complete' })).toBeNull();
        expect(screen.getByText('Cards not in any list: 0')).toBeTruthy();
        expect(screen.getByText('Unassigned pomodoros: 0')).toBeTruthy();
        expect(screen.getByText('Cards put back automatically: 0')).toBeTruthy();
        expect(screen.getByText('Loose pomodoros — manage them on the Kanban page')).toBeTruthy();
    });

    it('offers the log folder, the data check and done', () => {
        const { onClose, onOpenLogDir, onCheckData } = renderDialog(
            summary({ cardsOutsideLists: 1 })
        );

        fireEvent.click(screen.getByRole('button', { name: /Open Log Folder/ }));
        expect(onOpenLogDir).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Check & Repair Data/ }));
        expect(onCheckData).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Done/ }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
