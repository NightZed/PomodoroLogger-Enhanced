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

/** The extreme (black or white) that contrasts most with `surface`. */
const farSideOf = (surface: Rgb): Rgb =>
    rgbContrast(BLACK, surface) >= rgbContrast(WHITE, surface) ? BLACK : WHITE;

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
    const direction = farSideOf(against);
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
 * The colour a hand-picked board colour is shown with on the treemap and the
 * timeline blocks.
 *
 * This is the chart rule, not the board-mark rule: the first goal is keeping
 * text on a colour block readable (WCAG AA 4.5:1 against `tokens.text`); as a
 * second goal the colour is kept at least 1.5:1 away from the elevated
 * surface so the block does not melt into its page, but text readability wins
 * whenever the two goals conflict. Derived slot colours are never passed here.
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

    const direction = farSideOf(surface);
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

const manualSourceOf = (
    board: BoardColorEntry,
    options?: BoardColorOptions
): string | undefined => {
    if (options?.useManualColors === false) {
        return undefined;
    }
    if (!isManualBoardColor(board.color)) {
        return undefined;
    }
    return board.color.toLowerCase();
};

/** Contrast band a board mark (icon, stripe, mark chart) has to keep with its surface. */
const BOARD_MARK_MIN_CONTRAST = 3;
const BOARD_MARK_MAX_CONTRAST = 7;

/**
 * Mixes `base` towards `target` until `reached` holds for the contrast against
 * `against`, returning the least-moved quantized colour. The caller guarantees
 * `reached` is false at the start and true at the far end.
 */
const mixUntilContrast = (
    base: Rgb,
    target: Rgb,
    against: Rgb,
    reached: (contrast: number) => boolean
): Rgb => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 28; i += 1) {
        const middle = (low + high) / 2;
        if (reached(rgbContrast(quantize(mix(base, target, middle)), against))) {
            high = middle;
        } else {
            low = middle;
        }
    }
    let amount = high;
    let result = quantize(mix(base, target, amount));
    for (let step = 0; step < 200 && !reached(rgbContrast(result, against)); step += 1) {
        amount = Math.min(1, amount + 0.002);
        result = quantize(mix(base, target, amount));
    }
    return result;
};

/**
 * The colour a board mark (icon, stripe, summary bar) is shown with on `surface`.
 *
 * Unlike the chart rule, the goal here is that the mark itself stands out and
 * does not glare: only lightness moves (the hue is kept by mixing with black
 * or white) until the WCAG contrast against `surface` sits in the 3:1-7:1
 * band. On a light surface the colour is pushed darker, on a dark surface
 * lighter, and a colour already inside the band is returned unchanged.
 */
export function adaptBoardMarkColor(color: string, surface: string): string {
    const ink = parseHexColor(color);
    const background = parseHexColor(surface);
    if (!ink || !background) {
        return color.toLowerCase();
    }
    const rendered = quantize(ink);
    const current = rgbContrast(rendered, background);
    if (current >= BOARD_MARK_MIN_CONTRAST && current <= BOARD_MARK_MAX_CONTRAST) {
        return toHex(rendered);
    }
    // The far side is the extreme with more contrast against the surface:
    // black on a light surface, white on a dark surface. Moving towards it
    // makes the mark stand out; moving towards the opposite extreme pulls an
    // over-contrasting colour back under the ceiling.
    const farSide = farSideOf(background);
    if (current < BOARD_MARK_MIN_CONTRAST) {
        return toHex(
            mixUntilContrast(
                rendered,
                farSide,
                background,
                (contrast) => contrast >= BOARD_MARK_MIN_CONTRAST
            )
        );
    }
    const nearSide = farSide === BLACK ? WHITE : BLACK;
    return toHex(
        mixUntilContrast(
            rendered,
            nearSide,
            background,
            (contrast) => contrast <= BOARD_MARK_MAX_CONTRAST
        )
    );
}

interface BoardColorSlot {
    color: string;
    manual: boolean;
}

/**
 * Assigns every board name its source colour: a valid hand-picked colour when
 * present and allowed, otherwise the palette slot it owns. Boards are ordered
 * by creation time (name breaks ties) and every board - manual colour or not -
 * consumes its slot, so a duplicate name never shifts the next board and
 * clearing a manual colour later returns the same derived slot.
 */
const collectBoardSources = (
    boards: BoardColorSource | undefined,
    tokens: ThemeTokens,
    options?: BoardColorOptions
): Map<string, BoardColorSlot> => {
    const palette =
        tokens.treemapColors ??
        (tokens.base === 'dark' ? DARK_TREEMAP_COLORS : LIGHT_TREEMAP_COLORS);
    const sources = new Map<string, BoardColorSlot>();
    if (boards === undefined) {
        return sources;
    }
    const ordered = Object.values(boards)
        .filter((board): board is BoardColorEntry => board != null)
        .sort(
            (a, b) => (a.createdTime ?? 0) - (b.createdTime ?? 0) || a.name.localeCompare(b.name)
        );
    for (const board of ordered) {
        if (sources.has(board.name)) {
            continue;
        }
        const slotColor = palette[sources.size % palette.length];
        const manual = manualSourceOf(board, options);
        sources.set(
            board.name,
            manual === undefined
                ? { color: slotColor, manual: false }
                : { color: manual, manual: true }
        );
    }
    return sources;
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
    const sources = collectBoardSources(boards, tokens, options);
    const colors = new Map<string, string>();
    for (const [name, source] of sources) {
        // The treemap rule adapts hand-picked colours only; derived slots are
        // already tuned for their theme.
        colors.set(name, source.manual ? adaptBoardColor(source.color, tokens) : source.color);
    }

    // Unassigned sessions and sessions of a deleted board share one neutral
    // fill; the treemap already calls both of them "Unknown board".
    const fallback = tokens.textTertiary;
    return (boardName) =>
        boardName === undefined ? fallback : (colors.get(boardName) ?? fallback);
}

/**
 * The board-mark palette: each board resolves, for `surface`, to the colour
 * its icon, stripe and summary bar are drawn with. Derived slot colours go
 * through the same 3:1-7:1 rule as hand-picked ones (the treemap keeps them
 * raw, which is why this is a separate resolver).
 */
export function createBoardMarkColorOf(
    boards: BoardColorSource | undefined,
    tokens: ThemeTokens,
    surface: string,
    options?: BoardColorOptions
): BoardColorOf {
    const sources = collectBoardSources(boards, tokens, options);
    const colors = new Map<string, string>();
    for (const [name, source] of sources) {
        colors.set(name, adaptBoardMarkColor(source.color, surface));
    }
    const fallback = adaptBoardMarkColor(tokens.textTertiary, surface);
    return (boardName) =>
        boardName === undefined ? fallback : (colors.get(boardName) ?? fallback);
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
