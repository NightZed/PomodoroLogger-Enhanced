import {
    BOARD_ICON_OPTIONS,
    boardMarkCellStyle,
    boardMarkSurfaceStyle,
    getBoardIconOption,
    normalizeBoardColor,
    normalizeBoardColorStyle,
    resolveBoardMark,
    resolveBoardMarkVisual,
} from './boardMarks';

describe('board marks palette', () => {
    it('offers 24 distinct built-in icons with distinct labels', () => {
        expect(BOARD_ICON_OPTIONS).toHaveLength(24);
        expect(new Set(BOARD_ICON_OPTIONS.map((option) => option.key)).size).toBe(24);
        expect(new Set(BOARD_ICON_OPTIONS.map((option) => option.labelKey)).size).toBe(24);
        expect(getBoardIconOption('read')).toBeDefined();
        expect(getBoardIconOption('unknown-key')).toBeUndefined();
    });

    it('accepts only opaque six-digit hex colors and known styles', () => {
        expect(normalizeBoardColor('#F2D600')).toBe('#f2d600');
        expect(normalizeBoardColor('#abc')).toBeUndefined();
        expect(normalizeBoardColor('rgba(1, 2, 3, 1)')).toBeUndefined();
        expect(normalizeBoardColor(undefined)).toBeUndefined();

        expect(normalizeBoardColorStyle('stripe')).toBe('stripe');
        expect(normalizeBoardColorStyle('tint')).toBe('tint');
        expect(normalizeBoardColorStyle('border')).toBe('border');
        expect(normalizeBoardColorStyle('none')).toBeUndefined();
        expect(normalizeBoardColorStyle(undefined)).toBeUndefined();
    });

    it('takes the display colour from the shared board colour resolver', () => {
        const colorOf = () => '#112233';
        const resolved = resolveBoardMark(
            { name: 'Alpha', colorStyle: 'stripe' },
            colorOf,
            '#ffffff'
        );
        expect(resolved.visual.color).toBe('#112233');
        expect(resolved.visual.iconColor).toBe('#112233');
        expect(resolved.visual.stripeColor).toBe('#112233');
    });

    it('mixes the tint at 8% on a light surface and 15% on a dark one', () => {
        const light = resolveBoardMarkVisual('#f2d600', 'tint', '#ffffff');
        const dark = resolveBoardMarkVisual('#f2d600', 'tint', '#1f1f1f');

        expect(light.tintBackground).toBe('#fefceb');
        expect(dark.tintBackground).toBe('#3f3a1a');
    });

    it('mixes the border at 50% of the surface and the board color', () => {
        expect(resolveBoardMarkVisual('#f2d600', 'border', '#ffffff').borderColor).toBe('#f9eb80');
        expect(resolveBoardMarkVisual('#f2d600', 'border', '#1f1f1f').borderColor).toBe('#897b10');
    });

    it('uses the effective colour unchanged for the icon and the stripe', () => {
        const visual = resolveBoardMarkVisual('#f2d600', 'stripe', '#ffffff');
        expect(visual.iconColor).toBe('#f2d600');
        expect(visual.stripeColor).toBe('#f2d600');

        const tinted = resolveBoardMarkVisual('#efd300', 'tint', '#ffffff');
        expect(tinted.iconColor).toBe('#efd300');
        expect(tinted.tintBackground).toBe('#fefbeb');
    });

    it('translates the style into a surface style without changing the colour for no style', () => {
        const visual = resolveBoardMarkVisual('#f2d600', undefined, '#ffffff');
        expect(boardMarkSurfaceStyle(visual, undefined)).toEqual({});
        expect(boardMarkSurfaceStyle(visual, 'tint')).toEqual({
            backgroundColor: visual.tintBackground,
        });
        expect(boardMarkSurfaceStyle(visual, 'border')).toEqual({
            boxShadow: `inset 0 0 0 1.5px ${visual.borderColor}`,
        });
        expect(boardMarkSurfaceStyle(visual, 'stripe')).toEqual({
            boxShadow: `inset 5px 0 0 0 ${visual.stripeColor}`,
        });

        expect(boardMarkCellStyle(visual, 'tint', { first: false, last: false })).toEqual({
            backgroundColor: visual.tintBackground,
        });
        expect(boardMarkCellStyle(visual, 'stripe', { first: true, last: false })).toEqual({
            boxShadow: `inset 5px 0 0 0 ${visual.stripeColor}`,
        });
        expect(boardMarkCellStyle(visual, 'stripe', { first: false, last: false })).toEqual({});
    });
});
