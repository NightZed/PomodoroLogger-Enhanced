import { getBoardIconOption, normalizeBoardColor, normalizeBoardColorStyle } from './boardMarks';
import type { Card, CardMark } from './type';

export const CARD_MARK_FIELDS = ['icon', 'color', 'colorStyle'] as const;

/**
 * Keeps only the card mark values a card should store. Each field is
 * validated independently, matching board marks: an unknown icon is dropped
 * without discarding a valid colour or style, and malformed colours / styles
 * are omitted so they fall back to the default colour / no style when shown.
 */
export const normalizeCardMark = (value: {
    icon?: unknown;
    color?: unknown;
    colorStyle?: unknown;
}): CardMark => {
    const result: CardMark = {};
    if (typeof value.icon === 'string') {
        const icon = getBoardIconOption(value.icon)?.key;
        if (icon !== undefined) {
            result.icon = icon;
        }
    }
    const color = normalizeBoardColor(value.color);
    if (color !== undefined) {
        result.color = color;
    }
    const colorStyle = normalizeBoardColorStyle(value.colorStyle);
    if (colorStyle !== undefined) {
        result.colorStyle = colorStyle;
    }
    return result;
};

/** Replaces a card's mark with `mark`, dropping the keys that are absent. */
export const withCardMark = (card: Card, mark: CardMark): Card => {
    const next = { ...card };
    if (mark.icon === undefined) {
        delete next.icon;
    } else {
        next.icon = mark.icon;
    }
    if (mark.color === undefined) {
        delete next.color;
    } else {
        next.color = mark.color;
    }
    if (mark.colorStyle === undefined) {
        delete next.colorStyle;
    } else {
        next.colorStyle = mark.colorStyle;
    }
    return next;
};
