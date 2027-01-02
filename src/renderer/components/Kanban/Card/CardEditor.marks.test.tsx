/**
 * Card editor mark panel paths: the trigger sits left of the title, the
 * shared mark panel is seeded from the card, edits stay drafts committed only
 * by Save / Create, and clearing one part of the mark keeps the others.
 *
 * Icon grid, palette dots, style options and preview contrast live in
 * BoardMarkPanel.test.tsx; these cases keep the card-editor end-to-end paths
 * with every query scoped to the editor dialog, the mark panel dialog or the
 * popup layer that owns the slot panels.
 */
import { act, fireEvent, waitFor, within } from '@testing-library/react';

import {
    CARD,
    cleanupCardEditor,
    closeCardEditor,
    openCardEditor,
    renderCardEditor,
    renderOpenCardEditor,
} from './CardEditor.testSupport';
import { actions as timerActions } from '../../Timer/action';
import { lightTokens } from '../../../theme/tokens';
import { contrastRatio } from '../../../../../test/colorContrast';
import { fillPaletteSlot, popupLayer } from '../MarkPanel.testSupport';

const MARKED_CARD = {
    ...CARD,
    icon: 'code',
    color: '#eb5a46',
    colorStyle: 'tint',
};

/**
 * The card editor dialog stays mounted while closed; locate it by its title
 * role before the mark panel opens, then keep every editor query inside it.
 */
const editorDialog = (title: 'Edit' | 'Create a new card' = 'Edit'): HTMLElement =>
    within(popupLayer()).getByRole('dialog', { name: title });

/**
 * The trigger's aria-expanded is false while the panel is closed; filtering on
 * it first keeps the named role query from resolving every other editor button.
 */
const markTrigger = (editor: HTMLElement, name: string | RegExp = 'Card mark'): HTMLElement =>
    within(editor).getByRole('button', { name, expanded: false });

const openMarkPanel = (trigger: HTMLElement): HTMLElement => {
    fireEvent.click(trigger);
    return within(popupLayer()).getByRole('dialog', { name: 'Card mark' });
};

/**
 * Accepted test-only locator: BoardMarkPanel renders its Icon / Color /
 * Color style sections as plain headings over sibling divs with no group
 * role. Scoping the named role queries to one section keeps them from
 * resolving the accessible names of all ~44 panel buttons at once; without
 * that scoping the heavier card-editor cases cross the 10 s local budget.
 */
const section = (panel: HTMLElement, label: 'Icon' | 'Color' | 'Color style'): HTMLElement =>
    within(panel).getByText(label).nextElementSibling as HTMLElement;

/**
 * Finds the closed-panel trigger cheaply (expanded filter narrows the name
 * lookup to it) and looks up the Save / Create action separately; fetching
 * both in one unfiltered query computes accessible names for every editor
 * button.
 */
const editorControls = (editor: HTMLElement, action: 'Save' | 'Create') => {
    const buttons = within(editor).getAllByRole('button', {
        name: new RegExp(`^(Card mark.*|${action})$`),
    });
    const trigger = buttons.find((button) =>
        (button.getAttribute('aria-label') ?? '').startsWith('Card mark')
    );
    const actionButton = buttons.find((button) => (button.textContent ?? '').trim() === action);
    if (!trigger || !actionButton) {
        throw new Error(`Missing Card mark trigger or ${action} button`);
    }
    return { trigger, actionButton };
};

const clickButton = async (button: HTMLElement) => {
    await act(async () => {
        fireEvent.click(button);
    });
};

const triggerIcon = (trigger: HTMLElement): HTMLElement =>
    within(trigger).getByRole('img', { hidden: true }) as HTMLElement;

/** The colour painted on the trigger icon, read from computed style. */
const triggerColor = (trigger: HTMLElement): string => getComputedStyle(triggerIcon(trigger)).color;

describe('CardEditor card mark panel', () => {
    afterEach(cleanupCardEditor);

    it('places the mark trigger left of the title and opens the shared single panel', async () => {
        renderOpenCardEditor();
        const editor = editorDialog();

        const trigger = markTrigger(editor);
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        expect(
            trigger.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        // findByRole fails unless exactly one dialog is named "Card mark".
        const panel = openMarkPanel(trigger);
        expect(document.activeElement).toBe(panel);
    });

    it('seeds the panel from the card', async () => {
        renderOpenCardEditor(MARKED_CARD);
        const trigger = markTrigger(popupLayer(), 'Card mark · Code');
        const panel = openMarkPanel(trigger);

        const seeded = within(panel).getAllByRole('button', {
            name: /^(Code|Edit color #eb5a46|Tint background)$/,
        });
        expect(seeded).toHaveLength(3);
        for (const control of seeded) {
            expect(control.getAttribute('aria-pressed')).toBe('true');
        }
    });

    it('clears only the icon via "No icon" and keeps colour and style editable', async () => {
        const store = renderOpenCardEditor(MARKED_CARD).store;
        const { trigger, actionButton } = editorControls(popupLayer(), 'Save');
        const panel = openMarkPanel(trigger);

        const [noIcon, colorDot, stripe] = within(panel).getAllByRole('button', {
            name: /^(No icon|Use color #61bd4f|Left stripe)$/,
        });
        fireEvent.click(noIcon);
        // The colour and style sections stay available without an icon.
        expect(colorDot).toBeTruthy();
        expect(stripe).toBeTruthy();
        fireEvent.click(stripe);

        await clickButton(actionButton);
        await waitFor(() => {
            const card = store.getState().kanban.cards['card-1'];
            expect(card.icon).toBeUndefined();
            expect(card.color).toBe('#eb5a46');
            expect(card.colorStyle).toBe('stripe');
        });
    });

    it('clears colour with Default and style with No style without touching the icon', async () => {
        const store = renderOpenCardEditor(MARKED_CARD).store;
        const { trigger, actionButton } = editorControls(popupLayer(), 'Save');
        const panel = openMarkPanel(trigger);

        const [defaultColor, noStyle] = [
            within(section(panel, 'Color')).getByRole('button', { name: 'Default' }),
            within(section(panel, 'Color style')).getByRole('button', { name: 'No style' }),
        ];
        fireEvent.click(defaultColor);
        fireEvent.click(noStyle);
        await clickButton(actionButton);
        await waitFor(() => {
            const card = store.getState().kanban.cards['card-1'];
            expect(card.icon).toBe('code');
            expect(card.color).toBeUndefined();
            expect(card.colorStyle).toBeUndefined();
        });
    });

    it('shows the fallback icon colour within the readable band and ignores palette edits', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const trigger = markTrigger(popupLayer());
        const panel = openMarkPanel(trigger);

        fireEvent.click(within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }));
        expect(trigger.getAttribute('aria-label')).toBe('Card mark · Reading');
        const defaultShown = triggerColor(trigger);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        // Editing a shared palette slot does not move the fixed fallback colour.
        const nextPalette = store.getState().timer.boardColorPalette.slice();
        nextPalette[0] = '#112233';
        await act(async () => {
            await store.dispatch(timerActions.setBoardColorPalette(nextPalette) as any);
        });
        expect(triggerColor(trigger)).toBe(defaultShown);
    });

    it('shows the picked colour within the readable band and keeps it when the icon changes', async () => {
        renderOpenCardEditor();
        const trigger = markTrigger(popupLayer());
        const panel = openMarkPanel(trigger);

        const [reading, code] = within(section(panel, 'Icon')).getAllByRole('button', {
            name: /^(Reading|Code)$/,
        });
        const yellow = within(section(panel, 'Color')).getByRole('button', {
            name: 'Use color #f2d600',
        });
        expect(reading && code && yellow).toBeTruthy();

        fireEvent.click(reading);
        const defaultShown = triggerColor(trigger);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        fireEvent.click(yellow);
        const pickedShown = triggerColor(trigger);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(pickedShown).not.toBe(defaultShown);

        // Switching the icon keeps the hand-picked colour.
        fireEvent.click(code);
        expect(trigger.getAttribute('aria-label')).toBe('Card mark · Code');
        expect(triggerColor(trigger)).toBe(pickedShown);
    });

    it('returns to the fallback colour on Default', async () => {
        renderOpenCardEditor();
        const trigger = markTrigger(popupLayer());
        const panel = openMarkPanel(trigger);

        const reading = within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' });
        const [defaultColor, yellow] = within(section(panel, 'Color')).getAllByRole('button', {
            name: /^(Default|Use color #f2d600)$/,
        });
        fireEvent.click(reading);
        const defaultShown = triggerColor(trigger);
        fireEvent.click(yellow);
        expect(triggerColor(trigger)).not.toBe(defaultShown);

        // Default clears the hand-picked colour and returns to the fallback.
        fireEvent.click(defaultColor);
        expect(triggerColor(trigger)).toBe(defaultShown);
    });

    it('commits the shared palette draft when the card is saved, isolated from label colours', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const labelColorsBefore = store.getState().timer.labelColors;
        const { trigger, actionButton } = editorControls(popupLayer(), 'Save');
        const panel = openMarkPanel(trigger);

        await fillPaletteSlot(section(panel, 'Color'), 11, 'ABCDEF');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await clickButton(actionButton);
        await waitFor(() => {
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
            expect(store.getState().kanban.cards['card-1'].color).toBe('#abcdef');
        });
        expect(store.getState().timer.labelColors).toBe(labelColorsBefore);
    });

    it('discards card mark drafts when the editor closes without saving', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const trigger = markTrigger(popupLayer());
        const panel = openMarkPanel(trigger);

        const [reading, tint] = [
            within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }),
            within(section(panel, 'Color style')).getByRole('button', { name: 'Tint background' }),
        ];
        fireEvent.click(reading);
        fireEvent.click(tint);

        await closeCardEditor(store, 'card-1');
        const card = store.getState().kanban.cards['card-1'];
        expect(card.icon).toBeUndefined();
        expect(card.color).toBeUndefined();
        expect(card.colorStyle).toBeUndefined();
    });

    it('shows the stored palette when the editor reopens after discarding a palette draft', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const trigger = markTrigger(popupLayer());
        const panel = openMarkPanel(trigger);

        await fillPaletteSlot(section(panel, 'Color'), 11, 'abcdef');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await closeCardEditor(store, 'card-1');
        await openCardEditor(store, 'card-1');
        const reopened = openMarkPanel(trigger);
        const slots = within(section(reopened, 'Color')).getAllByRole('button', {
            name: /^(Add color 11|Edit color #abcdef)$/,
        });
        expect(slots.map((slot) => slot.getAttribute('aria-label'))).toEqual(['Add color 11']);
    });

    it('does not commit a discarded palette draft when the reopened editor is saved', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const { trigger, actionButton } = editorControls(popupLayer(), 'Save');
        const panel = openMarkPanel(trigger);

        await fillPaletteSlot(section(panel, 'Color'), 11, 'abcdef');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await closeCardEditor(store, 'card-1');
        await openCardEditor(store, 'card-1');

        // Saving the reopened session must not commit the discarded draft.
        await clickButton(actionButton);
        await waitFor(() => expect(store.getState().kanban.kanban.editCard.isEditing).toBe(false));
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();
    });

    it('closes only the panel on Escape and returns focus to the trigger', async () => {
        const store = renderOpenCardEditor(CARD).store;
        const editor = editorDialog();
        const trigger = markTrigger(editor);
        const panel = openMarkPanel(trigger);

        fireEvent.keyDown(panel, { key: 'Escape' });

        await waitFor(() =>
            expect(within(popupLayer()).queryByRole('dialog', { name: 'Card mark' })).toBeNull()
        );
        expect(document.activeElement).toBe(trigger);
        expect(trigger.getAttribute('aria-label')).toBe('Card mark');
        expect(store.getState().kanban.kanban.editCard.isEditing).toBe(true);
        expect(within(editor).getByRole('textbox', { name: 'Title' })).toBeTruthy();
    });

    it('creates a card with the chosen icon and style', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store);
        const editor = editorDialog('Create a new card');
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        const { trigger, actionButton } = editorControls(editor, 'Create');
        const panel = openMarkPanel(trigger);

        const [reading, stripe] = [
            within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }),
            within(section(panel, 'Color style')).getByRole('button', { name: 'Left stripe' }),
        ];
        fireEvent.click(reading);
        fireEvent.click(stripe);
        fireEvent.change(title, { target: { value: 'New marked card' } });

        await clickButton(actionButton);
        await waitFor(() => {
            const created = Object.values(store.getState().kanban.cards).find(
                (card: any) => card.title === 'New marked card'
            ) as any;
            expect(created).toMatchObject({ icon: 'read', colorStyle: 'stripe' });
            expect(created.color).toBeUndefined();
        });
    });

    it('creates a card with the palette draft committed', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store);
        const editor = editorDialog('Create a new card');
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        const { trigger, actionButton } = editorControls(editor, 'Create');
        const panel = openMarkPanel(trigger);

        await fillPaletteSlot(section(panel, 'Color'), 11, 'abcdef');
        fireEvent.change(title, { target: { value: 'New palette card' } });

        await clickButton(actionButton);
        await waitFor(() => {
            const created = Object.values(store.getState().kanban.cards).find(
                (card: any) => card.title === 'New palette card'
            ) as any;
            expect(created).toMatchObject({ color: '#abcdef' });
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
        });
    });
});
