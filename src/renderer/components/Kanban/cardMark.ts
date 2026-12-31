import type * as React from 'react';
import { adaptBoardMarkColor } from '../../../components/Visualization/boardColors';
import { CARD_HOVER_WASH_ALPHA, ThemeBase } from '../../theme/tokens';
import {
    boardMarkSurfaceStyle,
    getBoardIconOption,
    normalizeBoardColor,
    normalizeBoardColorStyle,
    resolveBoardMarkVisual,
} from './boardMarks';
import type { BoardMarkVisual } from './boardMarks';
import { mix, parseHexColor, toHex } from './Card/labelPalette';
import type { BoardColorStyle, Card, CardMark } from './type';

export const CARD_MARK_FIELDS = ['icon', 'color', 'colorStyle'] as const;

/** Fixed fallback colour for card marks; not a slot of the shared palette. */
export const CARD_MARK_FALLBACK_COLOR = '#0079bf';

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

/**
 * The source colour of a card mark: a valid hand-picked colour wins, then the
 * icon metadata default (reserved for future icon sections), then the fixed
 * card fallback.
 */
export const cardMarkSourceColor = (mark: CardMark): string => {
    const manual = normalizeBoardColor(mark.color);
    if (manual !== undefined) {
        return manual;
    }
    const iconDefault = normalizeBoardColor(getBoardIconOption(mark.icon)?.defaultColor);
    return iconDefault ?? CARD_MARK_FALLBACK_COLOR;
};

/** Effective card mark colour on a given surface (3:1-7:1 against it). */
export const resolveCardMarkColor = (mark: CardMark, surface: string): string =>
    adaptBoardMarkColor(cardMarkSourceColor(mark), surface);

export interface ResolvedCardMark {
    style: BoardColorStyle | undefined;
    visual: BoardMarkVisual;
    surfaceStyle: React.CSSProperties;
}

/**
 * Resolves a card mark for the surface it is painted on. The style is applied
 * whenever it is valid, independently of whether an icon is set.
 */
export const resolveCardMark = (mark: CardMark, surface: string): ResolvedCardMark => {
    const style = normalizeBoardColorStyle(mark.colorStyle);
    const visual = resolveBoardMarkVisual(resolveCardMarkColor(mark, surface), style, surface);
    return { style, visual, surfaceStyle: boardMarkSurfaceStyle(visual, style) };
};

/**
 * Opaque hover colour for a tinted card: the hover wash (see
 * `--pl-card-hover` in theme/globalStyle.ts) composited over the tint, so the
 * preview fade strips match the card underneath.
 */
export const cardTintHoverSolid = (tintBackground: string, base: ThemeBase): string => {
    const under = parseHexColor(tintBackground);
    if (!under) {
        return tintBackground;
    }
    const wash = base === 'dark' ? { r: 255, g: 255, b: 255 } : { r: 0, g: 0, b: 0 };
    return toHex(mix(under, wash, CARD_HOVER_WASH_ALPHA[base]));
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
