import * as React from 'react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { BoardMarkPanel } from './BoardMarkPanel';
import type { BoardColorStyle } from './type';
import { POPUP_CONTAINER_ID } from '../popupLayer';
import { LABEL_COLORS } from './Card/labelPalette';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
import {
    adaptBoardMarkColor,
    createBoardMarkColorOf,
} from '../../../components/Visualization/boardColors';

const FACTORY_PALETTE = [...LABEL_COLORS, null, null, null, null, null];
const SURFACE = lightTokens.bgElevated;

const popupLayer = () => document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;

const noop = () => undefined;

interface PanelHarnessProps {
    icon?: string;
    color?: string;
    colorStyle?: BoardColorStyle;
    palette?: Array<string | null>;
    effectiveColor?: string;
    panelLabel?: string;
    onIconChange?: (icon: string | undefined) => void;
    onColorChange?: (color: string | undefined) => void;
    onColorStyleChange?: (style: BoardColorStyle | undefined) => void;
    onPaletteChange?: (palette: Array<string | null>) => void;
    onRequestClose?: () => void;
}

const PanelHarness = (props: PanelHarnessProps) => {
    const [icon, setIcon] = React.useState(props.icon);
    const [color, setColor] = React.useState(props.color);
    const [colorStyle, setColorStyle] = React.useState(props.colorStyle);
    const [palette, setPalette] = React.useState<Array<string | null>>(
        () => props.palette ?? [...FACTORY_PALETTE]
    );

    return (
        <BoardMarkPanel
            icon={icon}
            color={color}
            colorStyle={colorStyle}
            palette={palette}
            effectiveColor={
                props.effectiveColor ?? adaptBoardMarkColor(color ?? LABEL_COLORS[0], SURFACE)
            }
            surface={SURFACE}
            panelLabel={props.panelLabel}
            onIconChange={(next) => {
                props.onIconChange?.(next);
                setIcon(next);
            }}
            onColorChange={(next) => {
                props.onColorChange?.(next);
                setColor(next);
            }}
            onColorStyleChange={(next) => {
                props.onColorStyleChange?.(next);
                setColorStyle(next);
            }}
            onPaletteChange={(next) => {
                props.onPaletteChange?.(next);
                setPalette(next);
            }}
            onRequestClose={props.onRequestClose ?? noop}
        />
    );
};

const renderPanel = (props: PanelHarnessProps = {}) => {
    const view = render(<PanelHarness {...props} />);
    const panel = within(view.container).getByRole('dialog', { name: 'Board mark' });
    return { ...view, panel };
};

const button = (container: HTMLElement, name: string | RegExp) =>
    within(container).getByRole('button', { name });

const slotPanel = (slot: number) =>
    within(popupLayer()).findByRole('group', { name: `Color slot ${slot}` });

describe('BoardMarkPanel', () => {
    beforeEach(() => {
        const layer = document.createElement('div');
        layer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(layer);
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it('offers the icon grid with a No icon choice', () => {
        const { panel } = renderPanel();

        expect(button(panel, 'Reading')).toBeTruthy();
        expect(button(panel, 'Code')).toBeTruthy();
        expect(button(panel, 'No icon')).toBeTruthy();
    });

    it('takes focus when it opens', () => {
        const { panel } = renderPanel();

        expect(document.activeElement).toBe(panel);
    });

    it('selects an icon and clears it through No icon', () => {
        const onIconChange = jest.fn();
        const { panel } = renderPanel({ onIconChange });
        const reading = button(panel, 'Reading');
        const noIcon = button(panel, 'No icon');
        expect(noIcon.getAttribute('aria-pressed')).toBe('true');

        fireEvent.click(reading);
        expect(onIconChange).toHaveBeenLastCalledWith('read');
        expect(reading.getAttribute('aria-pressed')).toBe('true');
        expect(noIcon.getAttribute('aria-pressed')).toBe('false');

        fireEvent.click(noIcon);
        expect(onIconChange).toHaveBeenLastCalledWith(undefined);
        expect(noIcon.getAttribute('aria-pressed')).toBe('true');
        expect(reading.getAttribute('aria-pressed')).toBe('false');
    });

    it('seeds the icon, colour and style from its props and clears them', () => {
        const onIconChange = jest.fn();
        const onColorChange = jest.fn();
        const onColorStyleChange = jest.fn();
        const { panel } = renderPanel({
            icon: 'code',
            color: '#eb5a46',
            colorStyle: 'tint',
            onIconChange,
            onColorChange,
            onColorStyleChange,
        });
        const code = button(panel, 'Code');
        const noIcon = button(panel, 'No icon');
        const color = button(panel, 'Edit color #eb5a46');
        const defaultColor = button(panel, 'Default');
        const tint = button(panel, 'Tint background');
        const noStyle = button(panel, 'No style');
        expect(code.getAttribute('aria-pressed')).toBe('true');
        expect(color.getAttribute('aria-pressed')).toBe('true');
        expect(tint.getAttribute('aria-pressed')).toBe('true');

        fireEvent.click(noIcon);
        fireEvent.click(defaultColor);
        fireEvent.click(noStyle);

        expect(onIconChange).toHaveBeenLastCalledWith(undefined);
        expect(onColorChange).toHaveBeenLastCalledWith(undefined);
        expect(onColorStyleChange).toHaveBeenLastCalledWith(undefined);
        expect(noIcon.getAttribute('aria-pressed')).toBe('true');
        expect(defaultColor.getAttribute('aria-pressed')).toBe('true');
        expect(noStyle.getAttribute('aria-pressed')).toBe('true');
    });

    it('shows the shared fifteen-slot palette with Default and five empty slots', () => {
        const { panel } = renderPanel();

        expect(button(panel, 'Default').getAttribute('aria-pressed')).toBe('true');
        expect(button(panel, 'Use color #61bd4f')).toBeTruthy();
        expect(button(panel, 'Use color #344563')).toBeTruthy();
        expect(within(panel).getAllByRole('button', { name: /^Add color 1[1-5]$/ })).toHaveLength(
            5
        );
    });

    it('renders a filled extra slot as a selectable colour', () => {
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        const { panel } = renderPanel({ palette });

        expect(button(panel, 'Use color #abcdef')).toBeTruthy();
    });

    it('selects a palette colour from a dot and marks it pressed over Default', () => {
        const onColorChange = jest.fn();
        const { panel } = renderPanel({ onColorChange });
        const defaultButton = button(panel, 'Default');

        fireEvent.click(button(panel, 'Use color #f2d600'));

        expect(onColorChange).toHaveBeenLastCalledWith('#f2d600');
        expect(button(panel, 'Edit color #f2d600').getAttribute('aria-pressed')).toBe('true');
        expect(defaultButton.getAttribute('aria-pressed')).toBe('false');
    });

    it('fills an empty palette slot and auto-selects its colour', async () => {
        const onPaletteChange = jest.fn();
        const onColorChange = jest.fn();
        const { panel } = renderPanel({ onPaletteChange, onColorChange });

        fireEvent.click(button(panel, 'Add color 11'));
        const slot = await slotPanel(11);
        const hex = within(slot).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'ABCDEF' } });
        fireEvent.blur(hex);

        const changed = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect(changed[10]).toBe('#abcdef');
        expect(onColorChange).toHaveBeenLastCalledWith('#abcdef');
        expect(button(panel, 'Edit color #abcdef').getAttribute('aria-pressed')).toBe('true');
    });

    it('edits the selected palette slot and follows its new colour', async () => {
        const onPaletteChange = jest.fn();
        const onColorChange = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        const { panel } = renderPanel({
            color: '#abcdef',
            palette,
            onPaletteChange,
            onColorChange,
        });
        const selected = button(panel, 'Edit color #abcdef');
        expect(selected.getAttribute('aria-pressed')).toBe('true');

        fireEvent.click(selected);
        const slot = await slotPanel(11);
        const hex = within(slot).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: '654321' } });
        fireEvent.blur(hex);

        const changed = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect(changed[10]).toBe('#654321');
        expect(onColorChange).toHaveBeenLastCalledWith('#654321');
        expect(button(panel, 'Edit color #654321').getAttribute('aria-pressed')).toBe('true');
    });

    it('clears a selected extra slot while keeping the pending colour', async () => {
        const onPaletteChange = jest.fn();
        const onColorChange = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        const { panel } = renderPanel({
            color: '#abcdef',
            palette,
            onPaletteChange,
            onColorChange,
        });

        fireEvent.click(button(panel, 'Edit color #abcdef'));
        const slot = await slotPanel(11);
        fireEvent.click(button(slot, 'Clear color'));

        const changed = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect(changed[10]).toBeNull();
        expect(onColorChange).not.toHaveBeenCalled();
        expect(button(panel, 'Add color 11')).toBeTruthy();
        expect(within(panel).queryByRole('button', { name: 'Edit color #abcdef' })).toBeNull();
        expect(button(panel, 'Default').getAttribute('aria-pressed')).toBe('false');
    });

    it('restores a factory slot and follows the factory colour', async () => {
        const onPaletteChange = jest.fn();
        const onColorChange = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[1] = '#123456';
        const { panel } = renderPanel({
            color: '#123456',
            palette,
            onPaletteChange,
            onColorChange,
        });

        fireEvent.click(button(panel, 'Edit color #123456'));
        const slot = await slotPanel(2);
        fireEvent.click(button(slot, 'Restore default'));

        const changed = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect(changed[1]).toBe('#f2d600');
        expect(onColorChange).toHaveBeenLastCalledWith('#f2d600');
        expect(button(panel, 'Edit color #f2d600').getAttribute('aria-pressed')).toBe('true');
    });

    it('offers the colour styles and marks the chosen one pressed', () => {
        const onColorStyleChange = jest.fn();
        const { panel } = renderPanel({ colorStyle: 'tint', onColorStyleChange });
        const noStyle = button(panel, 'No style');
        const stripe = button(panel, 'Left stripe');
        const tint = button(panel, 'Tint background');
        expect(button(panel, 'Tinted border')).toBeTruthy();
        expect(tint.getAttribute('aria-pressed')).toBe('true');
        expect(stripe.getAttribute('aria-pressed')).toBe('false');

        fireEvent.click(stripe);
        expect(onColorStyleChange).toHaveBeenLastCalledWith('stripe');
        expect(stripe.getAttribute('aria-pressed')).toBe('true');
        expect(tint.getAttribute('aria-pressed')).toBe('false');

        fireEvent.click(noStyle);
        expect(onColorStyleChange).toHaveBeenLastCalledWith(undefined);
        expect(noStyle.getAttribute('aria-pressed')).toBe('true');
    });

    it('keeps the palette swatch raw while the tint preview uses the adapted colour', () => {
        const { panel } = renderPanel({
            color: '#f2d600',
            colorStyle: 'tint',
            effectiveColor: adaptBoardMarkColor('#f2d600', SURFACE),
        });

        // The swatch stays the raw palette yellow (below 3:1 on the white
        // surface), unlike the adapted colour used for the mark itself.
        const swatch = button(panel, 'Edit color #f2d600');
        expect(contrastRatio(getComputedStyle(swatch).backgroundColor, SURFACE)).toBeLessThan(3);

        const tintButton = button(panel, 'Tint background');
        const tintPreview = within(tintButton).getByRole('img', { hidden: true });
        const previewColor = getComputedStyle(tintPreview).backgroundColor;
        expect(previewColor).not.toBe('');
        expect(contrastRatio(previewColor, SURFACE)).toBeGreaterThan(1.1);
    });

    it('previews the style with the adapted default colour when no colour was picked', () => {
        const derived = createBoardMarkColorOf(
            { preview: { name: 'Work' } },
            lightTokens,
            SURFACE,
            { useManualColors: false }
        )('Work');
        const { panel } = renderPanel({
            colorStyle: 'tint',
            effectiveColor: derived,
        });

        const tintButton = button(panel, 'Tint background');
        const tintPreview = within(tintButton).getByRole('img', { hidden: true });
        const previewColor = getComputedStyle(tintPreview).backgroundColor;
        expect(previewColor).not.toBe('');
        expect(contrastRatio(previewColor, SURFACE)).toBeGreaterThan(1.1);
    });
});
