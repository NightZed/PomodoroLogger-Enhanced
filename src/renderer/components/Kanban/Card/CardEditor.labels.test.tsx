/**
 * Regression: `mapCardEditorState` caches the props it derives from the board
 * and only rebuilds them when one of its recorded inputs changes. The shared
 * label palette was not part of that record, so a palette change never reached
 * the label editor's dots -- the first edit looked like it worked, later ones
 * kept rendering the cached colours.
 *
 * The card stores its label colour as a hex, so changing a palette slot must
 * not touch the card itself; only the dots in the editor follow the palette.
 */
import { act, fireEvent, screen } from '@testing-library/react';

import {
    CARD,
    cleanupCardEditor,
    openCardEditor,
    renderCardEditor,
} from './CardEditor.testSupport';
import { actions as timerActions } from '../../Timer/action';

const LABELLED_CARD = {
    ...CARD,
    labels: [{ name: 'bug', color: '#eb5a46' }],
};

describe('CardEditor label palette', () => {
    let store: any;

    beforeEach(() => {
        store = renderCardEditor(LABELLED_CARD).store;
    });

    afterEach(cleanupCardEditor);

    it('updates the dots when the shared palette changes', async () => {
        await openCardEditor(store, 'card-1');
        fireEvent.click(screen.getByText('bug'));

        expect(screen.getByRole('button', { name: 'Edit color #eb5a46' })).toBeTruthy();

        const next = store.getState().timer.labelColors.slice();
        next[3] = '#abcdef';
        await act(async () => {
            await store.dispatch(timerActions.setLabelColors(next) as any);
        });

        expect(screen.getByRole('button', { name: 'Edit color #abcdef' })).toBeTruthy();
        // The palette slot moved; the label on the card did not.
        expect(store.getState().kanban.cards['card-1'].labels[0].color).toBe('#eb5a46');
    });
});
