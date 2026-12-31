import * as React from 'react';
import { render, screen, within } from '@testing-library/react';
import { BoardIconGrid } from './BoardMarkPanel';
import {
    BOARD_ICON_OPTIONS,
    BOARD_ICON_SECTIONS,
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

    it('files every built-in icon under the general section', () => {
        expect(BOARD_ICON_SECTIONS.map((section) => section.key)).toEqual(['general']);
        expect(new Set(BOARD_ICON_OPTIONS.map((option) => option.section))).toEqual(
            new Set(['general'])
        );
    });

    it('renders the flat icon grid without a section heading while only one section exists', () => {
        render(<BoardIconGrid selected={undefined} onSelect={jest.fn()} />);

        expect(screen.getByRole('button', { name: 'Reading' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'No icon' })).toBeTruthy();
        expect(screen.queryByText('General')).toBeNull();
    });

    it('groups icons by section once a second section is added', () => {
        const readIcon = getBoardIconOption('read')!.Icon;
        const focusIcon = getBoardIconOption('focus')!.Icon;
        const options = [
            {
                key: 'read',
                labelKey: 'kanban.boardMarks.icons.read' as const,
                section: 'general',
                Icon: readIcon,
            },
            {
                key: 'spark',
                labelKey: 'kanban.boardMarks.icons.focus' as const,
                section: 'importance',
                Icon: focusIcon,
            },
        ];
        const sections = [
            { key: 'general', labelKey: 'kanban.boardMarks.iconSections.general' },
            { key: 'importance', labelKey: 'kanban.boardMarks.icons.focus' },
        ] as const;

        render(
            <BoardIconGrid
                selected={undefined}
                onSelect={jest.fn()}
                options={[
                    ...options,
                    {
                        key: 'ghost',
                        labelKey: 'kanban.boardMarks.icons.mood' as const,
                        section: 'unknown',
                        Icon: readIcon,
                    },
                ]}
                sections={sections}
            />
        );

        const general = screen.getByRole('group', { name: 'General' });
        const importance = screen.getByRole('group', { name: 'Focus' });
        expect(
            screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))
        ).toEqual(['General', 'Focus']);
        expect(within(general).getByRole('button', { name: 'Reading' })).toBeTruthy();
        expect(within(general).queryByRole('button', { name: 'Focus' })).toBeNull();
        expect(within(importance).getByRole('button', { name: 'Focus' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Mood' })).toBeNull();
        expect(screen.getAllByRole('button', { name: 'No icon' })).toHaveLength(1);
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

    it('tints the surface differently on light and dark surfaces', () => {
        const light = resolveBoardMarkVisual('#f2d600', 'tint', '#ffffff');
        const dark = resolveBoardMarkVisual('#f2d600', 'tint', '#1f1f1f');

        expect(light.tintBackground).not.toBe('#ffffff');
        expect(dark.tintBackground).not.toBe('#1f1f1f');
        expect(light.tintBackground).not.toBe(dark.tintBackground);
    });

    it('mixes the border from the surface and the board color', () => {
        const light = resolveBoardMarkVisual('#f2d600', 'border', '#ffffff');
        const dark = resolveBoardMarkVisual('#f2d600', 'border', '#1f1f1f');

        expect(light.borderColor).not.toBe('#ffffff');
        expect(dark.borderColor).not.toBe('#1f1f1f');
        expect(light.borderColor).not.toBe(dark.borderColor);
    });

    it('uses the effective colour unchanged for the icon and the stripe', () => {
        const visual = resolveBoardMarkVisual('#f2d600', 'stripe', '#ffffff');
        expect(visual.iconColor).toBe('#f2d600');
        expect(visual.stripeColor).toBe('#f2d600');

        const tinted = resolveBoardMarkVisual('#efd300', 'tint', '#ffffff');
        expect(tinted.iconColor).toBe('#efd300');
        expect(tinted.tintBackground).not.toBe('#ffffff');
    });

    it('translates the style into a surface style without changing the colour for no style', () => {
        const visual = resolveBoardMarkVisual('#f2d600', undefined, '#ffffff');
        expect(boardMarkSurfaceStyle(visual, undefined)).toEqual({});
        expect(boardMarkSurfaceStyle(visual, 'tint').backgroundColor).toBe(visual.tintBackground);
        expect(boardMarkSurfaceStyle(visual, 'border').boxShadow).toContain(visual.borderColor);
        expect(boardMarkSurfaceStyle(visual, 'stripe').boxShadow).toContain(visual.stripeColor);
    });
});
