import { adaptBoardMarkColor } from '../../../components/Visualization/boardColors';
import { darkTokens, lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
import {
    CARD_MARK_FALLBACK_COLOR,
    cardMarkSourceColor,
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

    it('adapts the fallback colour into the readable band on each surface', () => {
        const light = resolveCardMarkColor({ icon: 'read' }, lightTokens.bgElevated);
        const dark = resolveCardMarkColor({ icon: 'read' }, darkTokens.bgElevated);

        expect(light).toBe(adaptBoardMarkColor(CARD_MARK_FALLBACK_COLOR, lightTokens.bgElevated));
        expect(dark).toBe(adaptBoardMarkColor(CARD_MARK_FALLBACK_COLOR, darkTokens.bgElevated));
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
});
