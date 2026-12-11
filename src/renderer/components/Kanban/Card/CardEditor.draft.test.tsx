/**
 * Each open of the card editor is its own editing session: unsaved drafts and
 * validation errors belong to the card that was being edited, not to the
 * dialog (which `forceRender` keeps mounted while closed).
 *
 * Regression: closing an editor with a draft left the label name in the input
 * and the empty-title error on screen when the next session started (a new
 * card, or another card whose title is also empty).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';

import {
    cleanupCardEditor,
    closeCardEditor,
    openCardEditor,
    renderCardEditor,
} from './CardEditor.testSupport';

const TITLE_ERROR = 'Please input the title of card!';

describe('CardEditor editing session', () => {
    let store: any;

    beforeEach(() => {
        store = renderCardEditor().store;
    });

    afterEach(cleanupCardEditor);

    it('clears the empty-title error when the editor reopens', async () => {
        // Two empty titles in a row: seeding the same value back does not make
        // antd drop the previous error, so the message used to follow the
        // dialog from one blank card to the next (and to "create card").
        await openCardEditor(store);

        fireEvent.click(screen.getByRole('button', { name: 'Create' }));
        await waitFor(() => expect(screen.getByText(TITLE_ERROR)).toBeTruthy());

        await closeCardEditor(store);
        await openCardEditor(store);

        // The text is the visible contract; the node only leaves the DOM after
        // antd's help motion finishes, which jsdom reaches through its
        // motion deadline rather than an animation event.
        await waitFor(() => expect(screen.queryByText(TITLE_ERROR)).toBeNull(), { timeout: 6000 });
    });

    it('does not keep a half-typed label name when the editor reopens', async () => {
        await openCardEditor(store, 'card-1');

        const labelInput = screen.getByLabelText('Label name') as HTMLInputElement;
        fireEvent.change(labelInput, { target: { value: 'half-typed' } });
        expect(labelInput.value).toBe('half-typed');

        await closeCardEditor(store, 'card-1');
        await openCardEditor(store, 'card-1');

        expect((screen.getByLabelText('Label name') as HTMLInputElement).value).toBe('');
    });
});
