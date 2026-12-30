import * as React from 'react';
import {
    DARK_TREEMAP_COLORS,
    LIGHT_TREEMAP_COLORS,
    ThemeTokens,
} from '../../renderer/theme/tokens';
import { useThemeTokens } from '../../renderer/theme/useThemeTokens';
import {
    mix,
    parseHexColor,
    rgbContrast,
    toHex,
    type Rgb,
} from '../../renderer/components/Kanban/Card/labelPalette';

/** The minimum a board has to expose to take part in the board palette. */
export interface BoardColorEntry {
    name: string;
    createdTime?: number;
    /** Hand-picked opaque #rrggbb colour; overrides the derived palette slot. */
    color?: string;
}

export interface BoardColorOptions {
    /**
     * When false, hand-picked board colours are ignored and every board uses
     * its derived palette slot (the charts' "use board colors" switch).
     */
    useManualColors?: boolean;
}

const OPAQUE_HEX = /^#[0-9a-f]{6}$/i;

/** Whether a stored board colour is a usable opaque six-digit hex. */
export const isManualBoardColor = (value: unknown): value is string =>
    typeof value === 'string' && OPAQUE_HEX.test(value);
/** WCAG AA for normal text; the first goal of the readable colour rule. */
const MIN_TEXT_CONTRAST = 4.5;
/** Minimum separation from the elevated surface, best effort within the text goal. */
const MIN_SURFACE_CONTRAST = 1.5;
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };

const quantize = (color: Rgb): Rgb => parseHexColor(toHex(color)) as Rgb;

/**
 * Moves `base` towards black or white until it reaches `target` contrast
 * against `against`. The direction with more headroom against `against` is
 * chosen, so a dark text pushes colours lighter and a light text pushes them
 * darker.
 */
const toneAwayFrom = (base: Rgb, against: Rgb, target: number): Rgb => {
    const rendered = quantize(base);
    if (rgbContrast(rendered, against) >= target) {
        return rendered;
    }
    const direction = rgbContrast(BLACK, against) >= rgbContrast(WHITE, against) ? BLACK : WHITE;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 28; i += 1) {
        const middle = (low + high) / 2;
        if (rgbContrast(quantize(mix(base, direction, middle)), against) >= target) {
            high = middle;
        } else {
            low = middle;
        }
    }
    let result = mix(base, direction, high);
    for (let step = 0; step < 100 && rgbContrast(quantize(result), against) < target; step += 1) {
        high = Math.min(1, high + 0.01);
        result = mix(base, direction, high);
    }
    return quantize(result);
};

/**
 * The colour a hand-picked board colour is shown with in the active theme.
 *
 * The first goal is keeping text on a colour block readable: the result meets
 * WCAG AA (4.5:1) against `tokens.text`. As a second goal it is kept at least
 * 1.5:1 away from the elevated surface so the block does not melt into its
 * page, but text readability wins whenever the two goals conflict.
 *
 * Colours are stored as the raw hex the user picked; this only affects how
 * they are displayed, so switching themes never rewrites the database.
 */
export function adaptBoardColor(color: string, tokens: ThemeTokens): string {
    const ink = parseHexColor(color);
    const text = parseHexColor(tokens.text);
    const surface = parseHexColor(tokens.bgElevated);
    if (!ink || !text || !surface) {
        return color.toLowerCase();
    }

    let result = toneAwayFrom(ink, text, MIN_TEXT_CONTRAST);
    if (rgbContrast(result, surface) >= MIN_SURFACE_CONTRAST) {
        return toHex(result);
    }

    const direction = rgbContrast(BLACK, surface) >= rgbContrast(WHITE, surface) ? BLACK : WHITE;
    const textHolds = (amount: number) =>
        rgbContrast(quantize(mix(result, direction, amount)), text) >= MIN_TEXT_CONTRAST;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 28; i += 1) {
        const middle = (low + high) / 2;
        if (textHolds(middle)) {
            low = middle;
        } else {
            high = middle;
        }
    }
    const maxAmount = low;
    const furthest = quantize(mix(result, direction, maxAmount));
    if (rgbContrast(furthest, surface) < MIN_SURFACE_CONTRAST) {
        return toHex(furthest);
    }

    let surfaceLow = 0;
    let surfaceHigh = maxAmount;
    for (let i = 0; i < 28; i += 1) {
        const middle = (surfaceLow + surfaceHigh) / 2;
        if (
            rgbContrast(quantize(mix(result, direction, middle)), surface) >= MIN_SURFACE_CONTRAST
        ) {
            surfaceHigh = middle;
        } else {
            surfaceLow = middle;
        }
    }
    let final = quantize(mix(result, direction, surfaceHigh));
    for (
        let step = 0;
        step < 100 && rgbContrast(final, surface) < MIN_SURFACE_CONTRAST;
        step += 1
    ) {
        surfaceHigh = Math.min(maxAmount, surfaceHigh + 0.01);
        final = quantize(mix(result, direction, surfaceHigh));
    }
    if (rgbContrast(final, surface) >= MIN_SURFACE_CONTRAST && textHolds(surfaceHigh)) {
        result = final;
    } else {
        result = furthest;
    }
    return toHex(result);
}

const manualColorOf = (
    board: BoardColorEntry,
    tokens: ThemeTokens,
    options?: BoardColorOptions
): string | undefined => {
    if (options?.useManualColors === false) {
        return undefined;
    }
    if (!isManualBoardColor(board.color)) {
        return undefined;
    }
    return adaptBoardColor(board.color, tokens);
};

/**
 * Kept structural instead of importing `KanbanBoardState`: this module sits in
 * the shared visualisation library, and the History page, the Timer page and
 * their tests all pass their own board maps.
 */
export type BoardColorSource = {
    readonly [boardId: string]: BoardColorEntry | undefined;
};

export type BoardColorOf = (boardName: string | undefined) => string;

/**
 * One stable color per board name for the whole app.
 *
 * The treemap used to color blocks by their position in the value-sorted list,
 * so a board changed color as soon as it gained or lost hours; the timeline
 * next to it would then disagree with the block above. Both now resolve through
 * this function: boards are ordered by creation time (name breaks the tie, so
 * boards stored without `createdTime` still land in a stable order) and take
 * palette slots in that order. A new board only appends, so colors already on
 * screen never move.
 *
 * Keyed by name rather than id because the aggregated treemap data only carries
 * names (`aggPomodoro.ts` resolves board ids before handing them over). Two
 * boards sharing a name therefore share a color, which is also how they already
 * look in the treemap.
 */
export function createBoardColorOf(
    boards: BoardColorSource | undefined,
    tokens: ThemeTokens,
    options?: BoardColorOptions
): BoardColorOf {
    const palette =
        tokens.treemapColors ??
        (tokens.base === 'dark' ? DARK_TREEMAP_COLORS : LIGHT_TREEMAP_COLORS);
    const colors = new Map<string, string>();

    if (boards !== undefined) {
        const ordered = Object.values(boards)
            .filter((board): board is BoardColorEntry => board != null)
            .sort(
                (a, b) =>
                    (a.createdTime ?? 0) - (b.createdTime ?? 0) || a.name.localeCompare(b.name)
            );
        for (const board of ordered) {
            if (colors.has(board.name)) {
                continue;
            }
            // `size` instead of the loop index: a duplicated name must not eat a
            // palette slot, or every board after it would shift. A board with a
            // hand-picked colour still consumes its slot, so clearing that colour
            // later falls back to the same derived colour and no other board moves.
            const slotColor = palette[colors.size % palette.length];
            colors.set(board.name, manualColorOf(board, tokens, options) ?? slotColor);
        }
    }

    // Unassigned sessions and sessions of a deleted board share one neutral
    // fill; the treemap already calls both of them "Unknown board".
    return (boardName) =>
        boardName === undefined
            ? tokens.textTertiary
            : (colors.get(boardName) ?? tokens.textTertiary);
}

/** Theme-aware variant for components that render the color directly. */
export function useBoardColors(
    boards: BoardColorSource | undefined,
    options?: BoardColorOptions
): BoardColorOf {
    const { tokens } = useThemeTokens();
    const useManualColors = options?.useManualColors;
    return React.useMemo(
        () => createBoardColorOf(boards, tokens, { useManualColors }),
        [boards, tokens, useManualColors]
    );
}
