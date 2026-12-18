import { darkTokens, lightTokens } from '../../../theme/tokens';
import { LABEL_COLORS, labelPalette, normalizeLabelColors } from './labelPalette';

const LIGHT_SURFACE = lightTokens.bgElevated;
const DARK_SURFACE = darkTokens.bgElevated;
const SURFACES = [LIGHT_SURFACE, DARK_SURFACE];
/** The WCAG AA figure itself, not the module's constant. */
const AA_NORMAL_TEXT = 4.5;

/*
 * Independent WCAG helpers. Deliberately NOT imported from labelPalette: if
 * the module's own contrast maths is wrong, a test that reuses it would still
 * pass. These are the few lines of sRGB maths the standard defines.
 */
const luminance = (color: string): number => {
    const value = parseInt(color.slice(1), 16);
    const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrast = (first: string, second: string): number => {
    const la = luminance(first);
    const lb = luminance(second);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** HSL hue of a #rrggbb colour, for "the pill kept its hue" assertions. */
const hueOf = (color: string): number => {
    const value = parseInt(color.slice(1), 16);
    const r = ((value >> 16) & 255) / 255;
    const g = ((value >> 8) & 255) / 255;
    const b = (value & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta === 0) {
        return 0;
    }

    let hue: number;
    if (max === r) {
        hue = ((g - b) / delta) % 6;
    } else if (max === g) {
        hue = (b - r) / delta + 2;
    } else {
        hue = (r - g) / delta + 4;
    }

    const degrees = hue * 60;
    return degrees < 0 ? degrees + 360 : degrees;
};

const hueDistance = (first: number, second: number): number => {
    const raw = Math.abs(first - second) % 360;
    return raw > 180 ? 360 - raw : raw;
};

describe('kanban/labelPalette', () => {
    // Regression: pills used to be the solid label colour with fixed white
    // text, so white on #f2d600 was 1.5:1 and white on #51e898 1.6:1 -- the
    // exact bug this palette fixes. Both assertions below fail if anyone goes
    // back to a fixed text colour or drops the lightening/darkening step.
    it.each(SURFACES)('keeps every label text at AA contrast on %s', (surface) => {
        const failures = LABEL_COLORS.map((color) => {
            const style = labelPalette(color, surface);
            return { color, ratio: contrast(style.color, style.backgroundColor) };
        }).filter(({ ratio }) => ratio < AA_NORMAL_TEXT);

        expect(failures).toEqual([]);
    });

    // The whole point of B2: the lighting moved, the colour identity did not.
    // A pill must still read as "the yellow one" / "the blue one"; drifting
    // into another hue family would make the board harder to scan, and a
    // future tweak that just picks black/white text would break this.
    it.each(SURFACES)('keeps the pill hue recognisable on %s', (surface) => {
        const failures = LABEL_COLORS.map((color) => {
            const style = labelPalette(color, surface);
            return {
                color,
                fill: hueDistance(hueOf(color), hueOf(style.backgroundColor)),
                text: hueDistance(hueOf(color), hueOf(style.color)),
            };
        }).filter(({ fill, text }) => fill > 10 || text > 10);

        expect(failures).toEqual([]);
    });

    // Custom surfaces are not necessarily black or white. On a mid grey, black
    // text can still reach 4.5:1 while white cannot, so choosing the direction
    // by a lightness threshold would return white and silently break AA. The
    // direction has to be the one with the higher ceiling.
    it('keeps AA on a mid-grey surface', () => {
        const surface = '#808080';
        const failures = LABEL_COLORS.map((color) => {
            const style = labelPalette(color, surface);
            return { color, ratio: contrast(style.color, style.backgroundColor) };
        }).filter(({ ratio }) => ratio < AA_NORMAL_TEXT);

        expect(failures).toEqual([]);
    });

    it('mixes the fill from the label colour and the surface', () => {
        const light = labelPalette('#f2d600', LIGHT_SURFACE);
        const dark = labelPalette('#f2d600', DARK_SURFACE);

        // Same label, different surfaces: the fill must follow the surface.
        // A fixed fill could only be tuned for one theme. The direction is the
        // contract -- a tint darkens a white card and lightens a dark one.
        expect(luminance(light.backgroundColor)).toBeLessThan(luminance(LIGHT_SURFACE));
        expect(luminance(dark.backgroundColor)).toBeGreaterThan(luminance(DARK_SURFACE));
    });

    it('falls back to a transparent pill for a colour it cannot parse', () => {
        const style = labelPalette('not-a-colour', LIGHT_SURFACE);

        // An unparseable colour must not be turned into an invented hex: the
        // pill borrows the surrounding text colour instead.
        expect(style.backgroundColor).toBe('transparent');
        expect(style.color).toBe('inherit');
    });
});

describe('kanban/normalizeLabelColors', () => {
    const EMPTY_SLOTS = [null, null, null, null, null];
    const DEFAULT_PALETTE = [...LABEL_COLORS, ...EMPTY_SLOTS];

    it('returns a fresh factory palette for a value that is not an array', () => {
        const colors = normalizeLabelColors('not-an-array');

        expect(colors).toEqual(DEFAULT_PALETTE);
        // A shared array would let a caller mutate the factory defaults.
        expect(colors).not.toBe(DEFAULT_PALETTE);
    });

    it('fills missing slots from the factory palette at the same index', () => {
        // Appending defaults instead would shift every later slot when an
        // older or hand-edited settings row is shorter than the full palette.
        const colors = normalizeLabelColors(['#112233', '#445566']);

        expect(colors.slice(0, 2)).toEqual(['#112233', '#445566']);
        expect(colors.slice(2, LABEL_COLORS.length)).toEqual(LABEL_COLORS.slice(2));
        expect(colors.slice(LABEL_COLORS.length)).toEqual(EMPTY_SLOTS);
        expect(colors).toHaveLength(15);
    });

    it('truncates slots beyond the palette size', () => {
        expect(normalizeLabelColors(new Array(20).fill('#112233'))).toHaveLength(15);
    });

    it('expands short hex and lowercases long hex', () => {
        expect(normalizeLabelColors(['#ABC'])[0]).toBe('#aabbcc');
        expect(normalizeLabelColors(['#ABCDEF'])[0]).toBe('#abcdef');
    });

    it('replaces unparsable default slots with factory colours and leaves extra slots empty', () => {
        const colors = normalizeLabelColors(['rgba(1, 2, 3, 1)', '#12345678', '']);

        expect({
            slot0: colors[0],
            slot1: colors[1],
            slot2: colors[2],
            slot10: colors[10],
        }).toEqual({
            slot0: LABEL_COLORS[0],
            slot1: LABEL_COLORS[1],
            slot2: LABEL_COLORS[2],
            slot10: null,
        });
    });

    it('keeps duplicate colours, because a slot is a position', () => {
        const colors = normalizeLabelColors(['#112233', '#112233']);

        expect(colors[0]).toBe('#112233');
        expect(colors[1]).toBe('#112233');
    });

    it('keeps a filled extra slot and leaves the rest empty', () => {
        const colors = normalizeLabelColors([...LABEL_COLORS, '#abcdef']);

        expect(colors[10]).toBe('#abcdef');
        expect(colors[11]).toBeNull();
    });

    it('keeps a stored empty slot empty', () => {
        const colors = normalizeLabelColors([...LABEL_COLORS, null]);

        expect(colors[10]).toBeNull();
    });
});
