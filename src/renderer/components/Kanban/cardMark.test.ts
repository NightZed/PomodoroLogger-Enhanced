import { darkTokens, lightTokens } from '../../theme/tokens';
import { colorLuminance, contrastRatio } from '../../../../test/colorContrast';
import {
    CARD_MARK_FALLBACK_COLOR,
    cardMarkSourceColor,
    cardTintHoverSolid,
    resolveCardMark,
    resolveCardMarkColor,
} from './cardMark';

describe('card mark resolution', () => {
    it('prefers a hand-picked colour and falls back to the fixed card colour', () => {
        expect(cardMarkSourceColor({ icon: 'read' })).toBe(CARD_MARK_FALLBACK_COLOR);
        expect(cardMarkSourceColor({ color: '#F2D600' })).toBe('#f2d600');
        expect(cardMarkSourceColor({ icon: 'read', color: '#f2d600' })).toBe('#f2d600');
        // A malformed colour falls back instead of hiding the mark.
        expect(cardMarkSourceColor({ icon: 'read', color: 'oops' })).toBe(CARD_MARK_FALLBACK_COLOR);
    });

    it('keeps the displayed colour inside the 3:1-7:1 band on light and dark surfaces', () => {
        const light = resolveCardMarkColor({ color: '#f2d600' }, lightTokens.bgElevated);
        const dark = resolveCardMarkColor({ color: '#000000' }, darkTokens.bgElevated);

        // The low-contrast yellow is pushed darker on a light surface; black is
        // lifted lighter on a dark surface.
        expect(colorLuminance(light)).toBeLessThan(colorLuminance('#f2d600'));
        expect(colorLuminance(dark)).toBeGreaterThan(colorLuminance('#000000'));
        expect(contrastRatio(light, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(light, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(contrastRatio(dark, darkTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(dark, darkTokens.bgElevated)).toBeLessThanOrEqual(7);
    });

    it('adapts the fixed fallback colour on each surface too', () => {
        const light = resolveCardMarkColor({ icon: 'read' }, lightTokens.bgElevated);
        const dark = resolveCardMarkColor({ icon: 'read' }, darkTokens.bgElevated);

        expect(contrastRatio(light, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(light, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(contrastRatio(dark, darkTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(dark, darkTokens.bgElevated)).toBeLessThanOrEqual(7);
    });

    it('applies a saved style even when no icon is set', () => {
        const mark = resolveCardMark(
            { color: '#f2d600', colorStyle: 'stripe' },
            lightTokens.bgElevated
        );

        expect(mark.style).toBe('stripe');
        expect(mark.surfaceStyle.boxShadow).toContain(mark.visual.stripeColor);
    });

    it('ignores an unknown style and keeps a plain mark unstyled', () => {
        expect(
            resolveCardMark({ icon: 'read', colorStyle: 'glow' as any }, lightTokens.bgElevated)
                .surfaceStyle
        ).toEqual({});
        expect(resolveCardMark({}, lightTokens.bgElevated).surfaceStyle).toEqual({});
    });

    it('composites the hover wash over a tinted card in both directions', () => {
        const light = cardTintHoverSolid('#e3ddad', 'light');
        const dark = cardTintHoverSolid('#1f1f1f', 'dark');

        expect(colorLuminance(light)).toBeLessThan(colorLuminance('#e3ddad'));
        expect(colorLuminance(dark)).toBeGreaterThan(colorLuminance('#1f1f1f'));
    });
});
