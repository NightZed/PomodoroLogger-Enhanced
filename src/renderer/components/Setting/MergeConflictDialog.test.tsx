import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MergeConflictDialog } from './MergeConflictDialog';
import type { MergePreview } from '../../../shared/dataMerger/dataMerger';

const preview: MergePreview = {
    conflicts: [
        {
            id: 'card-field:c:title',
            kind: 'card-field',
            entityId: 'c',
            label: 'Write spec',
            field: 'title',
            local: 'Local title',
            import: 'Imported title',
        },
        {
            id: 'list-order:l',
            kind: 'list-order',
            entityId: 'l',
            label: 'Todo',
            local: 'A → B',
            import: 'B → A',
        },
    ],
    optional: [{ id: 'optional:cards', kind: 'cards', count: 2, defaultChoice: 'import' }],
};

describe('MergeConflictDialog', () => {
    it('selects imported file for every conflict by default and sends those choices', () => {
        const onConfirm = jest.fn();
        render(
            <MergeConflictDialog
                open
                token="tok"
                preview={preview}
                onCancel={jest.fn()}
                onConfirm={onConfirm}
            />
        );

        const dialog = screen.getByRole('dialog', { name: 'Resolve merge conflicts' });
        const confirm = within(dialog).getByRole('button', { name: 'Merge' });
        expect((confirm as HTMLButtonElement).disabled).toBe(false);
        expect(within(dialog).getByText('2 conflicts decided')).toBeTruthy();
        expect(
            (
                within(dialog).getByRole('radio', {
                    name: 'Write spec · Title: Imported file',
                }) as HTMLInputElement
            ).checked
        ).toBe(true);
        expect(
            (within(dialog).getByRole('checkbox', { name: '2 cards' }) as HTMLInputElement).checked
        ).toBe(true);
        fireEvent.click(confirm);

        expect(onConfirm).toHaveBeenCalledWith(
            {
                'card-field:c:title': 'import',
                'list-order:l': 'import',
                'optional:cards': 'import',
            },
            'tok'
        );
    });

    // Regression: global "use local/import" buttons must also toggle the
    // imported-only groups, not just the conflict radios.
    it('offers footer buttons to pick one side for every conflict and optional group', () => {
        const onConfirm = jest.fn();
        render(
            <MergeConflictDialog
                open
                token="tok"
                preview={preview}
                onCancel={jest.fn()}
                onConfirm={onConfirm}
            />
        );

        const dialog = screen.getByRole('dialog', { name: 'Resolve merge conflicts' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Use local for all' }));
        expect(within(dialog).getByText('2 conflicts decided')).toBeTruthy();
        expect(
            (
                within(dialog).getByRole('radio', {
                    name: 'Write spec · Title: Local',
                }) as HTMLInputElement
            ).checked
        ).toBe(true);
        expect(
            (within(dialog).getByRole('checkbox', { name: '2 cards' }) as HTMLInputElement).checked
        ).toBe(false);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
        expect(onConfirm).toHaveBeenLastCalledWith(
            {
                'card-field:c:title': 'local',
                'list-order:l': 'local',
                'optional:cards': 'local',
            },
            'tok'
        );

        fireEvent.click(within(dialog).getByRole('button', { name: 'Use imported for all' }));
        expect(
            (within(dialog).getByRole('checkbox', { name: '2 cards' }) as HTMLInputElement).checked
        ).toBe(true);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));
        expect(onConfirm).toHaveBeenLastCalledWith(
            {
                'card-field:c:title': 'import',
                'list-order:l': 'import',
                'optional:cards': 'import',
            },
            'tok'
        );
    });

    it('lets the user skip an imported-only group', () => {
        const onConfirm = jest.fn();
        render(
            <MergeConflictDialog
                open
                token="tok"
                preview={{ conflicts: [], optional: preview.optional }}
                onCancel={jest.fn()}
                onConfirm={onConfirm}
            />
        );

        const checkbox = screen.getByRole('checkbox', { name: '2 cards' }) as HTMLInputElement;
        expect(checkbox.checked).toBe(true);
        fireEvent.click(checkbox);
        expect(checkbox.checked).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
        expect(onConfirm).toHaveBeenCalledWith({ 'optional:cards': 'local' }, 'tok');
    });

    it('shows the board name beside a card conflict so equal titles stay distinguishable', () => {
        render(
            <MergeConflictDialog
                open
                token="tok"
                preview={{
                    conflicts: [
                        {
                            id: 'card-field:c:title',
                            kind: 'card-field',
                            entityId: 'c',
                            label: 'Write spec',
                            board: 'Work',
                            field: 'title',
                            local: 'Local',
                            import: 'Imported',
                        },
                    ],
                    optional: [],
                }}
                onCancel={jest.fn()}
                onConfirm={jest.fn()}
            />
        );

        expect(screen.getByText('Work: Write spec · Title')).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Work: Write spec · Title: Local' })).toBeTruthy();
    });

    it('shows the empty placeholder for a missing side and lets the user cancel', () => {
        const onCancel = jest.fn();
        const onConfirm = jest.fn();
        render(
            <MergeConflictDialog
                open
                token="tok"
                preview={{
                    conflicts: [
                        {
                            id: 'session-binding:s',
                            kind: 'session-binding',
                            entityId: 's',
                            label: 's',
                            local: 'Card A',
                            import: '',
                        },
                    ],
                    optional: [],
                }}
                onCancel={onCancel}
                onConfirm={onConfirm}
            />
        );

        expect(screen.getByText('(none)')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });
});
