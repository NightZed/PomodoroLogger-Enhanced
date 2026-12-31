import { screen } from '@testing-library/react';

import { cleanupCardEditor, openCardEditor, renderCardEditor } from './CardEditor.testSupport';

describe('CardEditor field hints', () => {
    let store: any;

    beforeEach(() => {
        store = renderCardEditor().store;
    });

    afterEach(cleanupCardEditor);

    it('guides empty fields with examples while keeping their names', async () => {
        await openCardEditor(store, 'card-1');

        const title = await screen.findByRole('textbox', { name: 'Title' });
        const description = await screen.findByRole('textbox', { name: 'Description' });

        expect({
            title: title.getAttribute('placeholder'),
            description: description.getAttribute('placeholder'),
        }).toEqual({
            title: 'e.g. Read One Hundred Years of Solitude',
            description: 'Add details, steps, or links…',
        });
    });
});
