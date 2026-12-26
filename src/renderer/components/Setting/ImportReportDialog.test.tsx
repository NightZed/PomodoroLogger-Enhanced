import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ImportReportDialog } from './ImportReportDialog';
import type { ImportSummary } from '../../../shared/dataTransfer/importSummary';

const summary = (
    over: Partial<ImportSummary['counts']> = {},
    unassignedBoards: ImportSummary['unassignedBoards'] = []
): ImportSummary => ({
    counts: {
        detachedCards: 0,
        orphanCards: 0,
        orphanLists: 0,
        deadMoves: 0,
        danglingBoardLists: 0,
        danglingListCards: 0,
        danglingCardSessions: 0,
        unassigned: 0,
        boardless: 0,
        invalidBoardFixable: 0,
        invalidBoardBlocked: 0,
        appHoursMismatch: 0,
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
    it('shows the check-and-repair tree with detailed titles and counts after a colon', () => {
        renderDialog(
            summary(
                {
                    detachedCards: 5,
                    orphanCards: 4,
                    orphanLists: 2,
                    deadMoves: 2,
                    danglingBoardLists: 1,
                    danglingListCards: 1,
                    danglingCardSessions: 1,
                    unassigned: 5,
                    boardless: 6,
                    invalidBoardFixable: 1,
                    invalidBoardBlocked: 2,
                    appHoursMismatch: 2,
                    rehomed: 7,
                },
                [
                    { boardId: 'b1', boardName: 'Work', count: 2 },
                    { boardId: 'b2', boardName: 'Study', count: 3 },
                ]
            )
        );

        const dialog = screen.getByRole('dialog', { name: 'Import complete' });
        const content = dialog.textContent ?? '';
        const ordered = [
            'Needs check and repair',
            'Cards not in any list: 9',
            'From deleted boards / lists: 5',
            'Not in any list: 4',
            'Lists not referenced by any board: 2',
            'Move records pointing to missing cards or lists: 2',
            'Invalid or repeated references: 3',
            'Pomodoros on a card with an invalid board: 3',
            'Can be fixed automatically: 1',
            'Handle their cards first: 2',
            'Pomodoros whose app hours do not match their total: 2',
            'Loose pomodoros — manage them on the Kanban page',
            'Pomodoros without a board: 6',
            'Unassigned pomodoros:',
        ];
        let previous = -1;
        for (const text of ordered) {
            const index = content.indexOf(text);
            expect({ text, found: index > previous }).toEqual({ text, found: true });
            previous = index;
        }

        const boardList = screen.getByRole('list');
        expect(
            within(boardList)
                .getAllByRole('listitem')
                .map((item) => item.textContent)
        ).toEqual(['Work: 2', 'Study: 3']);
        expect(screen.getByText('Cards put back automatically: 7')).toBeTruthy();
        expect(content.slice(content.indexOf('Other status'))).not.toContain('invalid board');
    });

    it('keeps the top-level rows at zero and hides their subgroups', () => {
        renderDialog(summary(), 'merge');

        expect(screen.getByRole('dialog', { name: 'Merge complete' })).toBeTruthy();
        expect(screen.queryByRole('dialog', { name: 'Import complete' })).toBeNull();
        for (const text of [
            'Cards not in any list: 0',
            'Lists not referenced by any board: 0',
            'Move records pointing to missing cards or lists: 0',
            'Invalid or repeated references: 0',
            'Pomodoros on a card with an invalid board: 0',
            'Pomodoros whose app hours do not match their total: 0',
            'Pomodoros without a board: 0',
            'Unassigned pomodoros: 0',
            'Cards put back automatically: 0',
        ]) {
            expect(screen.getByText(text)).toBeTruthy();
        }
        expect(screen.queryByText(/From deleted boards/)).toBeNull();
        expect(screen.queryByText(/^Not in any list:/)).toBeNull();
        expect(screen.queryByText(/Can be fixed automatically/)).toBeNull();
        expect(screen.queryByText(/Handle their cards first/)).toBeNull();
        expect(screen.getByText('Loose pomodoros — manage them on the Kanban page')).toBeTruthy();
    });

    it('expands both subgroups of a non-zero parent, including a zero child', () => {
        renderDialog(summary({ detachedCards: 2, invalidBoardFixable: 3 }));

        expect(screen.getByText('Cards not in any list: 2')).toBeTruthy();
        expect(screen.getByText('From deleted boards / lists: 2')).toBeTruthy();
        expect(screen.getByText('Not in any list: 0')).toBeTruthy();
        expect(screen.getByText('Pomodoros on a card with an invalid board: 3')).toBeTruthy();
        expect(screen.getByText('Can be fixed automatically: 3')).toBeTruthy();
        expect(screen.getByText('Handle their cards first: 0')).toBeTruthy();
    });

    it('offers the log folder, the data check and done', () => {
        const { onClose, onOpenLogDir, onCheckData } = renderDialog(summary({ detachedCards: 1 }));

        fireEvent.click(screen.getByRole('button', { name: /Open Log Folder/ }));
        expect(onOpenLogDir).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Check & Repair Data/ }));
        expect(onCheckData).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: /Done/ }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
