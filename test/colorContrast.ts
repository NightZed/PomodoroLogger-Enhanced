/** Colour helpers for tests that assert contrast instead of fixed hex values. */

interface Rgb {
    r: number;
    g: number;
    b: number;
}

export const parseColor = (value: string): Rgb | null => {
    const trimmed = value.trim();
    const hex = /^#([0-9a-f]{6})$/i.exec(trimmed);
    if (hex) {
        const n = parseInt(hex[1], 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
    if (rgb) {
        return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
    }
    return null;
};

const channelLuminance = (value: number): number => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

const luminance = ({ r, g, b }: Rgb): number =>
    0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);

/** Relative luminance of a CSS colour; throws when it is not a colour. */
export const colorLuminance = (value: string): number => {
    const parsed = parseColor(value);
    if (!parsed) {
        throw new Error(`Expected a colour, got ${JSON.stringify(value)}`);
    }
    return luminance(parsed);
};

/** WCAG contrast ratio of two CSS colours; throws when either is not a colour. */
export const contrastRatio = (a: string, b: string): number => {
    const la = colorLuminance(a);
    const lb = colorLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
