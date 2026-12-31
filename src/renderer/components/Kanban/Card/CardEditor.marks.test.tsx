/**
 * Card editor mark panel: the trigger sits left of the title, the panel is the
 * shared board-mark panel (icon grid, fifteen-slot palette, styles), every edit
 * is a draft committed only by Save / Create, and clearing the icon keeps the
 * saved colour and style.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

import {
    CARD,
    cleanupCardEditor,
    closeCardEditor,
    openCardEditor,
    renderCardEditor,
} from './CardEditor.testSupport';
import { actions as timerActions } from '../../Timer/action';
import { lightTokens } from '../../../theme/tokens';
import { contrastRatio } from '../../../../../test/colorContrast';

// Role queries with accessible names over the editor's antd cascade are slow
// in jsdom; keep the file-level room instead of shrinking assertions.
jest.setTimeout(90_000);

const MARKED_CARD = {
    ...CARD,
    icon: 'code',
    color: '#eb5a46',
    colorStyle: 'tint',
};

/**
 * The label editor keeps its own palette dots visible in the card editor, so
 * every mark-panel query is scoped to the mark dialog.
 */
const openMarkPanel = async (triggerName: string | RegExp = 'Card mark'): Promise<HTMLElement> => {
    fireEvent.click(screen.getByRole('button', { name: triggerName }));
    return screen.findByRole('dialog', { name: 'Card mark' });
};

const fillSlot = async (panel: HTMLElement, slot: number, hex: string) => {
    fireEvent.click(within(panel).getByRole('button', { name: `Add color ${slot}` }));
    const colorPanel = await screen.findByRole('group', { name: `Color slot ${slot}` });
    const box = within(colorPanel).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(box, { target: { value: hex } });
    fireEvent.blur(box);
};

describe('CardEditor card mark panel', () => {
    afterEach(cleanupCardEditor);

    it('places the mark trigger left of the title and opens the shared single panel', async () => {
        const store = renderCardEditor().store;
        await openCardEditor(store, 'card-1');

        const trigger = screen.getByRole('button', { name: 'Card mark' });
        const title = screen.getByRole('textbox', { name: 'Title' });
        expect(
            trigger.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        const panel = await openMarkPanel();

        expect(panel).toBe(document.activeElement);
        expect(within(panel).getByRole('button', { name: 'Reading' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'No icon' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Default' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Use color #61bd4f' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'No style' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Left stripe' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Tint background' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Tinted border' })).toBeTruthy();
    });

    it('seeds the panel from the card and saves icon, colour and style', async () => {
        const store = renderCardEditor(MARKED_CARD).store;
        await openCardEditor(store, 'card-1');

        const panel = await openMarkPanel('Card mark · Code');
        expect(
            within(panel).getByRole('button', { name: 'Code' }).getAttribute('aria-pressed')
        ).toBe('true');
        expect(
            within(panel)
                .getByRole('button', { name: 'Edit color #eb5a46' })
                .getAttribute('aria-pressed')
        ).toBe('true');
        expect(
            within(panel)
                .getByRole('button', { name: 'Tint background' })
                .getAttribute('aria-pressed')
        ).toBe('true');

        fireEvent.click(within(panel).getByRole('button', { name: 'Reading' }));
        fireEvent.click(within(panel).getByRole('button', { name: 'Use color #f2d600' }));
        fireEvent.click(within(panel).getByRole('button', { name: 'Left stripe' }));

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(store.getState().kanban.cards['card-1']).toMatchObject({
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'stripe',
            })
        );
    });

    it('clears only the icon via "No icon" and keeps colour and style editable', async () => {
        const store = renderCardEditor(MARKED_CARD).store;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel('Card mark · Code');

        fireEvent.click(within(panel).getByRole('button', { name: 'No icon' }));
        // The colour and style sections stay available without an icon.
        expect(within(panel).getByRole('button', { name: 'Use color #61bd4f' })).toBeTruthy();
        expect(within(panel).getByRole('button', { name: 'Left stripe' })).toBeTruthy();
        fireEvent.click(within(panel).getByRole('button', { name: 'Left stripe' }));

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() => {
            const card = store.getState().kanban.cards['card-1'];
            expect(card.icon).toBeUndefined();
            expect(card.color).toBe('#eb5a46');
            expect(card.colorStyle).toBe('stripe');
        });
    });

    it('clears colour with Default and style with No style without touching the icon', async () => {
        const store = renderCardEditor(MARKED_CARD).store;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel('Card mark · Code');

        fireEvent.click(within(panel).getByRole('button', { name: 'Default' }));
        fireEvent.click(within(panel).getByRole('button', { name: 'No style' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() => {
            const card = store.getState().kanban.cards['card-1'];
            expect(card.icon).toBe('code');
            expect(card.color).toBeUndefined();
            expect(card.colorStyle).toBeUndefined();
        });
    });

    it('shows the default icon colour within the readable band and follows the picked colour', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel();

        fireEvent.click(within(panel).getByRole('button', { name: 'Reading' }));
        const trigger = screen.getByRole('button', { name: 'Card mark · Reading' });
        const defaultShown = getComputedStyle(
            within(trigger).getByRole('img', { hidden: true })
        ).color;
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        // Editing a shared palette slot does not move the fixed fallback colour.
        const nextPalette = store.getState().timer.boardColorPalette.slice();
        nextPalette[0] = '#112233';
        await act(async () => {
            await store.dispatch(timerActions.setBoardColorPalette(nextPalette) as any);
        });
        expect(
            getComputedStyle(
                within(screen.getByRole('button', { name: 'Card mark · Reading' })).getByRole(
                    'img',
                    { hidden: true }
                )
            ).color
        ).toBe(defaultShown);

        fireEvent.click(within(panel).getByRole('button', { name: 'Use color #f2d600' }));
        const pickedShown = getComputedStyle(
            within(screen.getByRole('button', { name: 'Card mark · Reading' })).getByRole('img', {
                hidden: true,
            })
        ).color;
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(pickedShown).not.toBe(defaultShown);

        // Switching the icon keeps the hand-picked colour.
        fireEvent.click(within(panel).getByRole('button', { name: 'Code' }));
        expect(
            getComputedStyle(
                within(screen.getByRole('button', { name: 'Card mark · Code' })).getByRole('img', {
                    hidden: true,
                })
            ).color
        ).toBe(pickedShown);

        // Default clears the hand-picked colour and returns to the fallback.
        fireEvent.click(within(panel).getByRole('button', { name: 'Default' }));
        expect(
            getComputedStyle(
                within(screen.getByRole('button', { name: 'Card mark · Code' })).getByRole('img', {
                    hidden: true,
                })
            ).color
        ).toBe(defaultShown);
    });

    it('commits the shared palette draft when the card is saved, isolated from label colours', async () => {
        const store = renderCardEditor(CARD).store;
        const labelColorsBefore = store.getState().timer.labelColors;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel();

        await fillSlot(panel, 11, 'ABCDEF');
        expect(
            within(panel)
                .getByRole('button', { name: 'Edit color #abcdef' })
                .getAttribute('aria-pressed')
        ).toBe('true');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() => {
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
            expect(store.getState().kanban.cards['card-1'].color).toBe('#abcdef');
        });
        expect(store.getState().timer.labelColors).toBe(labelColorsBefore);
    });

    it('discards card mark and palette drafts when the editor closes without saving', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel();

        fireEvent.click(within(panel).getByRole('button', { name: 'Reading' }));
        fireEvent.click(within(panel).getByRole('button', { name: 'Tint background' }));
        await fillSlot(panel, 11, 'abcdef');

        await closeCardEditor(store, 'card-1');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();
        expect(store.getState().kanban.cards['card-1'].icon).toBeUndefined();

        await openCardEditor(store, 'card-1');
        const reopened = await openMarkPanel();
        expect(within(reopened).getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(within(reopened).queryByRole('button', { name: 'Edit color #abcdef' })).toBeNull();
    });

    it('closes only the panel on Escape and returns focus to the trigger', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const panel = await openMarkPanel();

        fireEvent.keyDown(within(panel).getByRole('button', { name: 'Reading' }), {
            key: 'Escape',
        });

        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Card mark' })).toBeNull());
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Card mark' }));
        expect(store.getState().kanban.kanban.editCard.isEditing).toBe(true);
        expect(screen.getByRole('textbox', { name: 'Title' })).toBeTruthy();
    });

    it('creates a card with the chosen mark and commits the palette draft', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store);
        const panel = await openMarkPanel();

        fireEvent.click(within(panel).getByRole('button', { name: 'Reading' }));
        fireEvent.click(within(panel).getByRole('button', { name: 'Left stripe' }));
        await fillSlot(panel, 11, 'abcdef');
        fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
            target: { value: 'New marked card' },
        });

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Create' }));
        });
        await waitFor(() => {
            const created = Object.values(store.getState().kanban.cards).find(
                (card: any) => card.title === 'New marked card'
            ) as any;
            expect(created).toMatchObject({
                icon: 'read',
                color: '#abcdef',
                colorStyle: 'stripe',
            });
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
        });
    });
});
