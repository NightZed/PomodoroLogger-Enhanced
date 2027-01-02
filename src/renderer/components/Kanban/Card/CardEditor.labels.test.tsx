/**
 * Regression: `mapCardEditorState` caches the props it derives from the board
 * and only rebuilds them when one of its recorded inputs changes. The shared
 * label palette was not part of that record, so a palette change never reached
 * the label editor's dots -- the first edit looked like it worked, later ones
 * kept rendering the cached colours.
 *
 * The card stores its label colour as a hex, so changing a palette slot must
 * not touch the card itself; only the dots in the editor follow the palette.
 *
 * The palette dots and slot panel behaviour lives in LabelEditor.test.tsx;
 * these cases keep only the end-to-end card-editor paths (shared palette
 * propagation, save commit, discard on close without saving).
 */
import { act, fireEvent, waitFor, within } from '@testing-library/react';

import {
    CARD,
    cleanupCardEditor,
    closeCardEditor,
    openCardEditor,
    renderCardEditor,
} from './CardEditor.testSupport';
import { actions as timerActions } from '../../Timer/action';
import { POPUP_CONTAINER_ID } from '../../popupLayer';
import { LABEL_COLORS } from './labelPalette';

const popupLayer = () => document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;

const LABELLED_CARD = {
    ...CARD,
    labels: [{ name: 'bug', color: '#eb5a46' }],
};

const openLabelPopover = (dialog: HTMLElement) => {
    fireEvent.click(within(dialog).getByText('bug'));
    return within(popupLayer()).getByRole('tooltip');
};

const editSlotFour = (popover: HTMLElement, hexValue: string) => {
    fireEvent.click(
        within(popover).getByRole('button', { name: 'Edit color #eb5a46', pressed: true })
    );
    const panel = within(popupLayer()).getByRole('group', { name: 'Color slot 4' });
    const hex = within(panel).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(hex, { target: { value: hexValue } });
    fireEvent.blur(hex);
};

describe('CardEditor label palette', () => {
    let store: any;

    beforeEach(() => {
        store = renderCardEditor(LABELLED_CARD).store;
    });

    afterEach(cleanupCardEditor);

    it('updates the dots when the shared palette changes', async () => {
        await openCardEditor(store, 'card-1');
        const dialog = within(popupLayer()).getByRole('dialog');
        const popover = openLabelPopover(dialog);

        expect(
            within(popover).getByRole('button', { name: 'Edit color #eb5a46', pressed: true })
        ).toBeTruthy();

        const next = store.getState().timer.labelColors.slice();
        next[3] = '#abcdef';
        await act(async () => {
            await store.dispatch(timerActions.setLabelColors(next) as any);
        });

        expect(
            within(popover).getByRole('button', { name: 'Edit color #abcdef', pressed: true })
        ).toBeTruthy();
        // The palette slot moved; the label on the card did not.
        expect(store.getState().kanban.cards['card-1'].labels[0].color).toBe('#eb5a46');
    });

    it('commits palette edits only when the card is saved', async () => {
        await openCardEditor(store, 'card-1');
        const dialog = within(popupLayer()).getByRole('dialog');
        const popover = openLabelPopover(dialog);
        editSlotFour(popover, '123456');

        // Still a draft: the shared palette has not moved yet.
        expect(store.getState().timer.labelColors[3]).toBe(LABEL_COLORS[3]);

        // Save through the editor's Ctrl+Enter shortcut (the toolbar button
        // calls the same onSave action).
        await act(async () => {
            fireEvent.keyDown(dialog, { key: 'Enter', ctrlKey: true });
        });

        await waitFor(() => expect(store.getState().timer.labelColors[3]).toBe('#123456'));
    });

    it('discards palette edits when the card editor is closed without saving', async () => {
        await openCardEditor(store, 'card-1');
        const dialog = within(popupLayer()).getByRole('dialog');
        const popover = openLabelPopover(dialog);
        editSlotFour(popover, '123456');

        expect(store.getState().timer.labelColors[3]).toBe(LABEL_COLORS[3]);

        await closeCardEditor(store, 'card-1');
        await openCardEditor(store, 'card-1');
        const reopened = openLabelPopover(dialog);

        // Reopening starts from the stored palette, not the discarded draft.
        expect(
            within(reopened).getByRole('button', { name: 'Edit color #eb5a46', pressed: true })
        ).toBeTruthy();
        expect(store.getState().timer.labelColors[3]).toBe(LABEL_COLORS[3]);
    });
});
