/**
 * Shared helpers for the board and card mark-panel tests: the factory palette,
 * the popup-layer lookup and the "fill a palette slot" interaction were
 * duplicated between BoardEditor.marks.test.tsx, CardEditor.marks.test.tsx and
 * BoardMarkPanel.test.tsx.
 */
import { fireEvent, within } from '@testing-library/react';
import { LABEL_COLORS } from './Card/labelPalette';
import { POPUP_CONTAINER_ID } from '../popupLayer';

export const FACTORY_PALETTE: Array<string | null> = [
    ...LABEL_COLORS,
    null,
    null,
    null,
    null,
    null,
];

/** Accessible-name matcher for the draft mark choices used across the editor suites. */
export const MARK_DRAFT_CHOICES = /^(Reading|Use color #f2d600|Left stripe)$/;

export const popupLayer = (): HTMLElement =>
    document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;

/** Mirrors Application, which renders the popup container before any dialog opens. */
export const ensurePopupLayer = (): HTMLElement => {
    const existing = document.getElementById(POPUP_CONTAINER_ID);
    if (existing) {
        return existing;
    }
    const layer = document.createElement('div');
    layer.id = POPUP_CONTAINER_ID;
    document.body.appendChild(layer);
    return layer;
};

/**
 * Opens an empty palette slot from `scope` (the mark panel dialog) and types a
 * hex value into its colour panel. The slot panel portals into the mark
 * popover inside the popup layer, so it is looked up there.
 */
export const fillPaletteSlot = async (scope: HTMLElement, slot: number, hex: string) => {
    fireEvent.click(within(scope).getByRole('button', { name: `Add color ${slot}` }));
    const panel = within(popupLayer()).getByRole('group', { name: `Color slot ${slot}` });
    const input = within(panel).getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: hex } });
    fireEvent.blur(input);
};
