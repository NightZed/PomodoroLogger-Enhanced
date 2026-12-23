import { createBoardColorOf } from './boardColors';
import { lightTokens, darkTokens } from '../../renderer/theme/tokens';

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
});
