/**
 * Card editor mark panel paths: the trigger sits left of the title, the
 * shared mark panel is seeded from the card, edits stay drafts committed only
 * by Save / Create, and clearing one part of the mark keeps the others.
 *
 * Icon grid, palette dots, style options and preview contrast live in
 * BoardMarkPanel.test.tsx; these cases keep the card-editor end-to-end paths
 * with every query scoped to the editor dialog, the mark panel dialog or the
 * modal's visible section it belongs to.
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
import { lightTokens } from '../../../theme/tokens';
import { contrastRatio } from '../../../../../test/colorContrast';

const MARKED_CARD = {
    ...CARD,
    icon: 'code',
    color: '#eb5a46',
    colorStyle: 'tint',
};

const popupLayer = () => document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;

/**
 * The card editor dialog stays mounted while closed; locate it by role before
 * the mark panel opens, then keep every editor query inside it.
 */
const editorDialog = (): HTMLElement => within(popupLayer()).getByRole('dialog');

/**
 * The panel renders its icon grid, colour row and style grid under visible
 * section labels. Scoping named queries to the section keeps them from
 * resolving every button in the panel.
 */
const section = (panel: HTMLElement, label: 'Icon' | 'Color' | 'Color style'): HTMLElement =>
    within(panel).getByText(label).nextElementSibling as HTMLElement;

const openMarkPanel = async (trigger: HTMLElement): Promise<HTMLElement> => {
    fireEvent.click(trigger);
    return within(popupLayer()).findByRole('dialog', { name: 'Card mark' });
};

/**
 * The slot colour panels portal into the popover that owns the mark panel, so
 * they sit beside the dialog inside the same popover.
 */
const popoverScope = (panel: HTMLElement): HTMLElement => {
    let root = panel;
    while (root.parentElement && root.parentElement.id !== POPUP_CONTAINER_ID) {
        root = root.parentElement;
    }
    return root;
};

const fillSlot = async (panel: HTMLElement, slot: number, hex: string) => {
    fireEvent.click(
        within(section(panel, 'Color')).getByRole('button', { name: `Add color ${slot}` })
    );
    const colorPanel = await within(popoverScope(panel)).findByRole('group', {
        name: `Color slot ${slot}`,
    });
    const box = within(colorPanel).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(box, { target: { value: hex } });
    fireEvent.blur(box);
};

const triggerIcon = (trigger: HTMLElement): HTMLElement =>
    within(trigger).getByRole('img', { hidden: true }) as HTMLElement;

/** The colour painted on the trigger icon. */
const triggerColor = (trigger: HTMLElement): string => getComputedStyle(triggerIcon(trigger)).color;

/**
 * Save through the editor's Ctrl+Enter shortcut: the toolbar Save / Create
 * buttons call the same onSave action, and their click paths are covered by
 * the other card-editor suites.
 */
const saveWithShortcut = async (editor: HTMLElement) => {
    await act(async () => {
        fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    });
};

describe('CardEditor card mark panel', () => {
    afterEach(cleanupCardEditor);

    it('places the mark trigger left of the title and opens the shared single panel', async () => {
        const store = renderCardEditor().store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();

        const trigger = within(editor).getByRole('button', {
            name: 'Card mark',
            expanded: false,
        });
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        expect(
            trigger.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        // findByRole fails unless exactly one dialog is named "Card mark".
        await openMarkPanel(trigger);
    });

    it('seeds the panel from the card and saves icon, colour and style', async () => {
        const store = renderCardEditor(MARKED_CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', {
            name: 'Card mark · Code',
            expanded: false,
        });
        const panel = await openMarkPanel(trigger);

        expect(within(panel).getByRole('button', { name: 'Code', pressed: true })).toBeTruthy();
        expect(
            within(panel).getByRole('button', { name: 'Edit color #eb5a46', pressed: true })
        ).toBeTruthy();
        expect(
            within(panel).getByRole('button', { name: 'Tint background', pressed: true })
        ).toBeTruthy();

        const icons = within(section(panel, 'Icon')).getAllByRole('button', {
            name: /^Reading$/,
        });
        const colors = within(section(panel, 'Color')).getAllByRole('button', {
            name: /^Use color #f2d600$/,
        });
        const styles = within(section(panel, 'Color style')).getAllByRole('button', {
            name: /^Left stripe$/,
        });
        expect([icons, colors, styles].map((group) => group.length)).toEqual([1, 1, 1]);
        fireEvent.click(icons[0]);
        fireEvent.click(colors[0]);
        fireEvent.click(styles[0]);

        await saveWithShortcut(editor);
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
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', {
            name: 'Card mark · Code',
            expanded: false,
        });
        const panel = await openMarkPanel(trigger);

        fireEvent.click(within(section(panel, 'Icon')).getByRole('button', { name: 'No icon' }));
        // The colour and style sections stay available without an icon.
        const colorDot = within(section(panel, 'Color')).getByRole('button', {
            name: 'Use color #61bd4f',
        });
        const stripe = within(section(panel, 'Color style')).getByRole('button', {
            name: 'Left stripe',
        });
        expect(colorDot).toBeTruthy();
        expect(stripe).toBeTruthy();
        fireEvent.click(stripe);

        await saveWithShortcut(editor);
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
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', {
            name: 'Card mark · Code',
            expanded: false,
        });
        const panel = await openMarkPanel(trigger);

        const defaultColor = within(section(panel, 'Color')).getByRole('button', {
            name: 'Default',
        });
        const noStyle = within(section(panel, 'Color style')).getByRole('button', {
            name: 'No style',
        });
        fireEvent.click(defaultColor);
        fireEvent.click(noStyle);
        await saveWithShortcut(editor);
        await waitFor(() => {
            const card = store.getState().kanban.cards['card-1'];
            expect(card.icon).toBe('code');
            expect(card.color).toBeUndefined();
            expect(card.colorStyle).toBeUndefined();
        });
    });

    it('shows the fallback icon colour within the readable band and ignores palette edits', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        fireEvent.click(within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }));
        expect(
            within(trigger.parentElement as HTMLElement).getByRole('button', {
                name: 'Card mark · Reading',
            })
        ).toBe(trigger);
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

    it('follows the picked colour on the trigger and returns to the fallback on Default', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        const icons = within(section(panel, 'Icon')).getAllByRole('button', {
            name: /^(Reading|Code)$/,
        });
        const colors = within(section(panel, 'Color')).getAllByRole('button', {
            name: /^(Default|Use color #f2d600)$/,
        });
        expect([icons.length, colors.length]).toEqual([2, 2]);
        const [reading, code] = icons;
        const [defaultColor, yellow] = colors;

        // The icon paints the resolved colour inline; the computed-style band of
        // the rendered icon is covered by Card.marks.test and cardMark.test.
        const shownColor = () => triggerIcon(trigger).style.color;

        fireEvent.click(reading);
        const defaultShown = shownColor();
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        fireEvent.click(yellow);
        const pickedShown = shownColor();
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(pickedShown).not.toBe(defaultShown);

        // Switching the icon keeps the hand-picked colour.
        fireEvent.click(code);
        expect(
            within(trigger.parentElement as HTMLElement).getByRole('button', {
                name: 'Card mark · Code',
            })
        ).toBe(trigger);
        expect(shownColor()).toBe(pickedShown);

        // Default clears the hand-picked colour and returns to the fallback.
        fireEvent.click(defaultColor);
        expect(shownColor()).toBe(defaultShown);
    });

    it('commits the shared palette draft when the card is saved, isolated from label colours', async () => {
        const store = renderCardEditor(CARD).store;
        const labelColorsBefore = store.getState().timer.labelColors;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        await fillSlot(panel, 11, 'ABCDEF');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await saveWithShortcut(editor);
        await waitFor(() => {
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
            expect(store.getState().kanban.cards['card-1'].color).toBe('#abcdef');
        });
        expect(store.getState().timer.labelColors).toBe(labelColorsBefore);
    });

    it('discards card mark drafts when the editor closes without saving', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        fireEvent.click(within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }));
        fireEvent.click(
            within(section(panel, 'Color style')).getByRole('button', {
                name: 'Tint background',
            })
        );

        await closeCardEditor(store, 'card-1');
        const card = store.getState().kanban.cards['card-1'];
        expect(card.icon).toBeUndefined();
        expect(card.color).toBeUndefined();
        expect(card.colorStyle).toBeUndefined();
    });

    it('discards the palette draft when the editor closes without saving', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        await fillSlot(panel, 11, 'abcdef');
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();

        await closeCardEditor(store, 'card-1');
        await openCardEditor(store, 'card-1');
        // Saving the reopened session must not commit the discarded draft.
        await saveWithShortcut(editor);
        await waitFor(() => expect(store.getState().kanban.kanban.editCard.isEditing).toBe(false));
        expect(store.getState().timer.boardColorPalette[10]).toBeNull();
    });

    it('closes only the panel on Escape and returns focus to the trigger', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store, 'card-1');
        const editor = editorDialog();
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        fireEvent.keyDown(within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }), {
            key: 'Escape',
        });

        await waitFor(() =>
            expect(within(popupLayer()).queryByRole('dialog', { name: 'Card mark' })).toBeNull()
        );
        expect(document.activeElement).toBe(trigger);
        expect(
            within(trigger.parentElement as HTMLElement).getByRole('button', {
                name: 'Card mark',
                expanded: false,
            })
        ).toBe(trigger);
        expect(store.getState().kanban.kanban.editCard.isEditing).toBe(true);
        expect(within(editor).getByRole('textbox', { name: 'Title' })).toBeTruthy();
    });

    it('creates a card with the chosen icon and style', async () => {
        const store = renderCardEditor(CARD).store;
        await openCardEditor(store);
        const editor = editorDialog();
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        fireEvent.click(within(section(panel, 'Icon')).getByRole('button', { name: 'Reading' }));
        fireEvent.click(
            within(section(panel, 'Color style')).getByRole('button', { name: 'Left stripe' })
        );
        fireEvent.change(title, { target: { value: 'New marked card' } });

        await saveWithShortcut(editor);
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
        const editor = editorDialog();
        const title = within(editor).getByRole('textbox', { name: 'Title' });
        const trigger = within(editor).getByRole('button', { name: 'Card mark', expanded: false });
        const panel = await openMarkPanel(trigger);

        await fillSlot(panel, 11, 'abcdef');
        fireEvent.change(title, { target: { value: 'New palette card' } });

        await saveWithShortcut(editor);
        await waitFor(() => {
            const created = Object.values(store.getState().kanban.cards).find(
                (card: any) => card.title === 'New palette card'
            ) as any;
            expect(created).toMatchObject({ color: '#abcdef' });
            expect(store.getState().timer.boardColorPalette[10]).toBe('#abcdef');
        });
    });
});
