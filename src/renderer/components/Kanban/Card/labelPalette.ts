/**
 * Label pill colours for the kanban card face and the label editor.
 *
 * A label pill used to be the label colour filled solid with white text, which
 * is unreadable for the bright palette entries: white on #f2d600 (yellow) is
 * 1.5:1, on #51e898 (light green) 1.6:1. The pill is now the label colour
 * tinted onto the current surface, with the text mixed towards black or white
 * until it meets a contrast target. Hue is preserved, so the label still reads
 * as "the yellow one" — only its lightness moves.
 *
 * There is deliberately no outline: a 1px same-hue border on a rounded pill
 * antialiased badly against both surfaces. The tint alone carries the edge.
 *
 * Everything is expressed against the surface the pill sits on
 * (`--pl-bg-elevated`: card face, editor dialog, suggestion dropdown are all
 * that colour), so light and dark surfaces get different values from the same
 * rule. A custom surface only has to be passed in — nothing here reads the
 * theme itself.
 */

export interface LabelPaletteStyle {
    backgroundColor: string;
    color: string;
}

/** How much of the label colour is mixed into the surface for the pill background. */
const LABEL_TINT_ALPHA = 0.25;
/** WCAG AA for normal text. Kept private: the test asserts the 4.5 standard, not this constant. */
const LABEL_TEXT_MIN_CONTRAST = 4.5;

/**
 * Factory defaults for the ten default slots of the label palette. Slots
 * beyond these ten start empty and can be filled by the user; this array is
 * also the per-slot reset value for the first ten.
 */
export const LABEL_COLORS = [
    '#61bd4f',
    '#f2d600',
    '#ff9f1a',
    '#eb5a46',
    '#c377e0',
    '#0079bf',
    '#00c2e0',
    '#51e898',
    '#f78eb3',
    '#344563',
];

/** Ten default slots plus five that start empty. */
export const LABEL_COLOR_SLOTS = 15;

export interface Rgb {
    r: number;
    g: number;
    b: number;
}

const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };

export const parseHexColor = (value: string): Rgb | null => {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
    if (!match) {
        return null;
    }

    const hex =
        match[1].length === 3
            ? match[1]
                  .split('')
                  .map((channel) => channel + channel)
                  .join('')
            : match[1];
    const parsed = parseInt(hex, 16);
    return { r: (parsed >> 16) & 255, g: (parsed >> 8) & 255, b: parsed & 255 };
};

export const toHex = ({ r, g, b }: Rgb): string =>
    '#' +
    [r, g, b]
        .map((channel) =>
            Math.round(Math.max(0, Math.min(255, channel)))
                .toString(16)
                .padStart(2, '0')
        )
        .join('');

/** Channel-wise mix in sRGB space: `amount` is the share of `over`. */
export const mix = (under: Rgb, over: Rgb, amount: number): Rgb => ({
    r: under.r + (over.r - under.r) * amount,
    g: under.g + (over.g - under.g) * amount,
    b: under.b + (over.b - under.b) * amount,
});

const channelToLinear = (channel: number): number => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
};

export const relativeLuminance = ({ r, g, b }: Rgb): number =>
    0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);

/** WCAG contrast ratio between two colours. */
export const rgbContrast = (a: Rgb, b: Rgb): number => {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** Contrast after the 8-bit round-trip the browser will actually show. */
const quantizedContrast = (color: Rgb, surface: Rgb): number =>
    rgbContrast(parseHexColor(toHex(color)) as Rgb, surface);

/**
 * Moves `base` towards black or white until it reaches `target` against
 * `surface`. The direction is the one with the higher ceiling (black or white
 * in isolation): a lightness threshold misjudges mid tones, where black
 * reaches 4.5:1 but white does not, and would leave a custom surface with
 * unreadable text. All pills on one surface still move in the same direction.
 */
export const toneForContrast = (base: Rgb, surface: Rgb, target: number): Rgb => {
    // Compare against the surface as it will actually be painted (8-bit
    // rounded), not the float mix: the difference decides the last decimal of
    // the ratio the test measures.
    const rendered = parseHexColor(toHex(surface)) as Rgb;
    if (rgbContrast(base, rendered) >= target) {
        // Return the painted value, not the float: callers stringify it.
        return parseHexColor(toHex(base)) as Rgb;
    }

    const direction = rgbContrast(BLACK, rendered) >= rgbContrast(WHITE, rendered) ? BLACK : WHITE;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 28; i += 1) {
        const middle = (low + high) / 2;
        if (rgbContrast(mix(base, direction, middle), rendered) >= target) {
            high = middle;
        } else {
            low = middle;
        }
    }

    // Rounding to #rrggbb can cost a fraction of a point (e.g. 4.4996:1);
    // step past the target so the rendered pill keeps the promised ratio.
    let result = mix(base, direction, high);
    for (let step = 0; step < 100 && quantizedContrast(result, rendered) < target; step += 1) {
        high = Math.min(1, high + 0.01);
        result = mix(base, direction, high);
    }

    return result;
};

export const FALLBACK_STYLE: LabelPaletteStyle = {
    backgroundColor: 'transparent',
    color: 'inherit',
};

export function labelPalette(color: string, surface: string): LabelPaletteStyle {
    const ink = parseHexColor(color);
    const base = parseHexColor(surface);
    if (!ink || !base) {
        return FALLBACK_STYLE;
    }

    const background = parseHexColor(toHex(mix(base, ink, LABEL_TINT_ALPHA))) as Rgb;
    return {
        backgroundColor: toHex(background),
        color: toHex(toneForContrast(ink, background, LABEL_TEXT_MIN_CONTRAST)),
    };
}

/**
 * Resolver handed to the components through `LabelPaletteContext`. Palette
 * entries are precomputed and every other colour (a label stored by an older
 * version, say) is computed once on first use — a card list renders the same
 * chips over and over, so the map lookup keeps the render path flat.
 */
export function createLabelPalette(surface: string): (color: string) => LabelPaletteStyle {
    const cache = new Map<string, LabelPaletteStyle>();
    for (const color of LABEL_COLORS) {
        cache.set(color, labelPalette(color, surface));
    }

    return (color: string) => {
        const cached = cache.get(color);
        if (cached) {
            return cached;
        }

        const style = labelPalette(color, surface);
        cache.set(color, style);
        return style;
    };
}

/**
 * Canonical form of the editable palette stored in the settings table.
 *
 * Slot identity is the position, not the colour: the same colour may occupy
 * two slots, and duplicate colours are therefore kept. The first ten slots are
 * the default palette and fall back to their factory colour; the last five
 * start empty (`null`) and hold a colour only once the user fills them.
 *
 * A slot whose stored value is missing or unparsable falls back to the value
 * for that same index — appending defaults instead would shift every later
 * slot when an older or hand-edited settings row is shorter than the full
 * palette.
 *
 * Returns a fresh array on every call, so the store, the settings row and a
 * reset never share one (same reason as `distractingList`).
 */
export function normalizeLabelColors(value: unknown): Array<string | null> {
    const source = Array.isArray(value) ? value : [];
    return Array.from({ length: LABEL_COLOR_SLOTS }, (_, index) => {
        const fallback = index < LABEL_COLORS.length ? LABEL_COLORS[index] : null;
        const candidate = source[index];
        if (typeof candidate !== 'string') {
            return fallback;
        }

        const parsed = parseHexColor(candidate);
        return parsed ? toHex(parsed) : fallback;
    });
}

/**
 * Canonical form of the board palette stored in the settings table.
 *
 * Same slot rules as the label palette -- ten factory colours followed by
 * five empty slots -- but a separate setting: editing a board colour slot
 * never touches the label palette and vice versa.
 */
export function normalizeBoardColorPalette(value: unknown): Array<string | null> {
    return normalizeLabelColors(value);
}
