import { getBoardIconOption, normalizeBoardColor, normalizeBoardColorStyle } from './boardMarks';
import type { CardMark } from './type';

/**
 * Keeps only the card mark values a card should store: unknown icons drop the
 * whole mark, malformed colours and styles are omitted so they fall back to
 * the default colour / no style when displayed.
 */
export const normalizeCardMark = (value: {
    icon?: unknown;
    color?: unknown;
    colorStyle?: unknown;
}): CardMark => {
    if (typeof value.icon !== 'string') {
        return {};
    }
    const icon = getBoardIconOption(value.icon)?.key;
    if (icon === undefined) {
        return {};
    }
    const result: CardMark = { icon };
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
