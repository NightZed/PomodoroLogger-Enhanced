import { adaptBoardColor, createBoardColorOf } from './boardColors';
import { lightTokens, darkTokens } from '../../renderer/theme/tokens';

/** Independent WCAG contrast values for the colour rules under test. */
const toLinear = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const luminance = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return (
        0.2126 * toLinear((n >> 16) & 255) +
        0.7152 * toLinear((n >> 8) & 255) +
        0.0722 * toLinear(n & 255)
    );
};
const contrast = (a: string, b: string) => {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

describe('adaptBoardColor', () => {
    it('keeps a bright hand-picked color bright in light theme and darkens it for dark theme text', () => {
        const light = adaptBoardColor('#f2d600', lightTokens);
        const dark = adaptBoardColor('#f2d600', darkTokens);

        expect(contrast(light, lightTokens.text)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(dark, darkTokens.text)).toBeGreaterThanOrEqual(4.5);
        // Best-effort separation from the page: yellow on white needs a slight dim.
        expect(contrast(light, lightTokens.bgElevated)).toBeGreaterThanOrEqual(1.5);
        expect(contrast(dark, darkTokens.bgElevated)).toBeGreaterThanOrEqual(1.5);
        // Light theme stays a light yellow, dark theme turns into a dark olive.
        expect(luminance(light)).toBeGreaterThan(0.4);
        expect(luminance(dark)).toBeLessThan(0.3);
    });

    it('lifts a dark hand-picked color in the light theme', () => {
        const lifted = adaptBoardColor('#344563', lightTokens);

        expect(lifted).not.toBe('#344563');
        expect(luminance(lifted)).toBeGreaterThan(luminance('#344563'));
        expect(contrast(lifted, lightTokens.text)).toBeGreaterThanOrEqual(4.5);
    });

    it('sacrifices surface separation before text readability', () => {
        const light = adaptBoardColor('#000000', lightTokens);
        const dark = adaptBoardColor('#ffffff', darkTokens);

        expect(contrast(light, lightTokens.text)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(dark, darkTokens.text)).toBeGreaterThanOrEqual(4.5);
    });

    it('leaves the derived palette colors of boards without a hand-picked color untouched', () => {
        const boards = {
            a: { name: 'Alpha', createdTime: 1 },
            b: { name: 'Beta', createdTime: 2 },
        };
        const colorOf = createBoardColorOf(boards, lightTokens);

        expect(colorOf('Alpha')).toBe(lightTokens.treemapColors?.[0]);
        expect(colorOf('Beta')).toBe(lightTokens.treemapColors?.[1]);
    });
});

describe('createBoardColorOf', () => {
    it('keeps every board on its color when a newer board joins', () => {
        const before = createBoardColorOf({ a: { name: 'Alpha', createdTime: 1 } }, lightTokens);
        const after = createBoardColorOf(
            { a: { name: 'Alpha', createdTime: 1 }, b: { name: 'Beta', createdTime: 2 } },
            lightTokens
        );

        expect(after('Alpha')).toBe(before('Alpha'));
        expect(after('Beta')).not.toBe(after('Alpha'));
    });

    it('does not depend on the order the board map happens to hold', () => {
        const alphaFirst = createBoardColorOf(
            { a: { name: 'Alpha', createdTime: 5 }, b: { name: 'Beta', createdTime: 5 } },
            lightTokens
        );
        const betaFirst = createBoardColorOf(
            { b: { name: 'Beta', createdTime: 5 }, a: { name: 'Alpha', createdTime: 5 } },
            lightTokens
        );

        expect(alphaFirst('Alpha')).toBe(betaFirst('Alpha'));
    });

    it('gives unassigned sessions a color outside the board palette', () => {
        const colorOf = createBoardColorOf({ a: { name: 'Alpha', createdTime: 1 } }, lightTokens);

        expect(lightTokens.treemapColors).not.toContain(colorOf(undefined));
    });

    it('does not let a duplicated name shift the next board on the palette', () => {
        const withDuplicate = createBoardColorOf(
            {
                a: { name: 'Alpha', createdTime: 1 },
                duplicated: { name: 'Alpha', createdTime: 2 },
                b: { name: 'Beta', createdTime: 3 },
            },
            lightTokens
        );
        const withoutDuplicate = createBoardColorOf(
            { a: { name: 'Alpha', createdTime: 1 }, b: { name: 'Beta', createdTime: 3 } },
            lightTokens
        );

        expect(withDuplicate('Beta')).toBe(withoutDuplicate('Beta'));
    });

    it('takes its colors from the palette of the active theme', () => {
        const boards = { a: { name: 'Alpha', createdTime: 1 } };

        expect([lightTokens.treemapColors, darkTokens.treemapColors]).toEqual([
            expect.arrayContaining([createBoardColorOf(boards, lightTokens)('Alpha')]),
            expect.arrayContaining([createBoardColorOf(boards, darkTokens)('Alpha')]),
        ]);
    });

    it('uses a valid hand-picked color instead of the derived slot', () => {
        const withManual = createBoardColorOf(
            {
                a: { name: 'Alpha', createdTime: 1, color: '#EB5A46' },
                b: { name: 'Beta', createdTime: 2 },
            },
            lightTokens
        );

        expect(withManual('Alpha')).toBe(adaptBoardColor('#eb5a46', lightTokens));
        // Beta keeps the second palette slot: taking a manual color still
        // consumes Alpha's slot, so clearing it later never shifts Beta.
        const derivedOnly = createBoardColorOf(
            { a: { name: 'Alpha', createdTime: 1 }, b: { name: 'Beta', createdTime: 2 } },
            lightTokens
        );
        expect(withManual('Beta')).toBe(derivedOnly('Beta'));
    });

    it('falls back to the derived color when the stored color is invalid', () => {
        const derived = createBoardColorOf({ a: { name: 'Alpha', createdTime: 1 } }, lightTokens);
        const broken = createBoardColorOf(
            { a: { name: 'Alpha', createdTime: 1, color: 'not-a-color' } },
            lightTokens
        );

        expect(broken('Alpha')).toBe(derived('Alpha'));
    });

    it('ignores hand-picked colors when the chart switch is off', () => {
        const boards = { a: { name: 'Alpha', createdTime: 1, color: '#eb5a46' } };
        const derived = createBoardColorOf({ a: { name: 'Alpha', createdTime: 1 } }, lightTokens);

        expect(createBoardColorOf(boards, lightTokens, { useManualColors: false })('Alpha')).toBe(
            derived('Alpha')
        );
    });
});
