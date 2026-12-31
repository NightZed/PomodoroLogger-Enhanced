import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Form } from 'antd';
import { EditKanbanForm } from './BoardEditor';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { LABEL_COLORS } from './Card/labelPalette';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';

// Accessible-name role queries over the editor's antd cascade are slow in
// jsdom (roughly 15-20 s per full interaction locally, about twice on CI).
jest.setTimeout(90_000);

const FeedbackProviders = ({ children }: { children: React.ReactNode }) => (
    <AntdApp>
        <FeedbackContextBridge />
        {children}
    </AntdApp>
);

const renderEditor = (ui: React.ReactElement) => render(ui, { wrapper: FeedbackProviders });

const FACTORY_PALETTE = [...LABEL_COLORS, null, null, null, null, null];

const Harness = (props: {
    visible?: boolean;
    isCreating?: boolean;
    onSave?: jest.Mock;
    icon?: string;
    color?: string;
    colorStyle?: 'stripe' | 'tint' | 'border';
    boardName?: string;
    boardColorPalette?: Array<string | null>;
    onBoardColorPaletteChange?: (palette: Array<string | null>) => void;
}) => {
    const [form] = Form.useForm();
    return (
        <EditKanbanForm
            boardId="board-1"
            boardName={props.boardName ?? 'Work'}
            icon={props.icon}
            color={props.color}
            colorStyle={props.colorStyle}
            boardColorPalette={props.boardColorPalette}
            onBoardColorPaletteChange={props.onBoardColorPaletteChange}
            form={form}
            visible={props.visible ?? true}
            isCreating={props.isCreating ?? false}
            onSave={props.onSave ?? jest.fn()}
            onCancel={jest.fn()}
            onDelete={jest.fn()}
            nameValidator={() => true}
        />
    );
};

/** Feeds the committed palette back as the prop, like the real store does. */
const PaletteHarness = (props: {
    visible?: boolean;
    isCreating?: boolean;
    onSave?: jest.Mock;
    color?: string;
    colorStyle?: 'stripe' | 'tint' | 'border';
    initialPalette?: Array<string | null>;
}) => {
    const [palette, setPalette] = React.useState(props.initialPalette ?? FACTORY_PALETTE);
    return (
        <Harness
            visible={props.visible}
            isCreating={props.isCreating}
            onSave={props.onSave}
            color={props.color}
            colorStyle={props.colorStyle}
            boardColorPalette={palette}
            onBoardColorPaletteChange={setPalette}
        />
    );
};

describe('EditKanbanForm board mark', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    const openPanel = (name: string | RegExp = 'Board mark') => {
        fireEvent.click(screen.getByRole('button', { name }));
    };

    const fillSlot = async (slot: number, hex: string) => {
        fireEvent.click(screen.getByRole('button', { name: `Add color ${slot}` }));
        const panel = await screen.findByRole('group', { name: `Color slot ${slot}` });
        const box = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(box, { target: { value: hex } });
        fireEvent.blur(box);
    };

    it('shows one trigger left of the name field and opens the single mark panel', async () => {
        renderEditor(<Harness />);

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const name = screen.getByRole('textbox', { name: 'Name' });
        // The trigger precedes the name input in the name row.
        expect(
            trigger.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        openPanel();

        expect(await screen.findByRole('button', { name: 'Reading' })).toBeTruthy();
        expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Board mark' }));
        expect(screen.getByRole('button', { name: 'No icon' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Default' })).toBeTruthy();
        // The colour row is the shared fifteen-slot palette, not fixed presets.
        expect(screen.getByRole('button', { name: 'Use color #61bd4f' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Use color #344563' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'No style' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Left stripe' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Tint background' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Tinted border' })).toBeTruthy();
    });

    it('previews the derived default color and the picked color within the readable band', () => {
        const first = renderEditor(<Harness icon="code" />);
        const defaultTrigger = screen.getByRole('button', { name: 'Board mark · Code' });
        const defaultShown = getComputedStyle(
            within(defaultTrigger).getByRole('img', { hidden: true })
        ).color;
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        first.unmount();

        renderEditor(<Harness icon="code" color="#f2d600" />);
        const markedTrigger = screen.getByRole('button', { name: 'Board mark · Code' });
        const pickedShown = getComputedStyle(
            within(markedTrigger).getByRole('img', { hidden: true })
        ).color;
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(pickedShown).not.toBe(defaultShown);
    });

    it('shows a tint preview while keeping the palette swatch raw', async () => {
        renderEditor(<Harness icon="code" color="#f2d600" colorStyle="tint" />);
        openPanel('Board mark · Code');

        // The swatch stays the raw palette yellow (below 3:1 on the white
        // surface), unlike the adapted colour used for the mark itself.
        const swatch = screen.getByRole('button', { name: 'Edit color #f2d600' });
        const swatchColor = getComputedStyle(swatch).backgroundColor;
        expect(contrastRatio(swatchColor, lightTokens.bgElevated)).toBeLessThan(3);

        const tintButton = screen.getByRole('button', { name: 'Tint background' });
        const tintPreview = within(tintButton).getByRole('img', { hidden: true });
        const previewColor = getComputedStyle(tintPreview).backgroundColor;
        expect(previewColor).not.toBe('');
        expect(contrastRatio(previewColor, lightTokens.bgElevated)).toBeGreaterThan(1.1);
    });

    it('previews the style with the adapted default color when no color was picked', async () => {
        renderEditor(<Harness icon="code" colorStyle="tint" />);
        openPanel('Board mark · Code');

        const tintButton = screen.getByRole('button', { name: 'Tint background' });
        const tintPreview = within(tintButton).getByRole('img', { hidden: true });
        const previewColor = getComputedStyle(tintPreview).backgroundColor;
        expect(previewColor).not.toBe('');
        expect(contrastRatio(previewColor, lightTokens.bgElevated)).toBeGreaterThan(1.1);
    });

    it('keeps the panel open while choosing icon, color and style', async () => {
        renderEditor(<Harness />);
        openPanel();
        await screen.findByRole('button', { name: 'Reading' });

        fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
        expect(screen.getByRole('button', { name: 'Board mark · Reading' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Reading' }).getAttribute('aria-pressed')).toBe(
            'true'
        );

        fireEvent.click(screen.getByRole('button', { name: 'Use color #f2d600' }));
        expect(
            screen.getByRole('button', { name: 'Edit color #f2d600' }).getAttribute('aria-pressed')
        ).toBe('true');
        expect(screen.getByRole('button', { name: 'Default' }).getAttribute('aria-pressed')).toBe(
            'false'
        );

        fireEvent.click(screen.getByRole('button', { name: 'Left stripe' }));
        expect(
            screen.getByRole('button', { name: 'Left stripe' }).getAttribute('aria-pressed')
        ).toBe('true');

        // Still open after all three picks.
        expect(screen.getByRole('button', { name: 'Reading' })).toBeTruthy();
    });

    it('closes on Escape and returns focus to the trigger', async () => {
        renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        fireEvent.click(trigger);
        await screen.findByRole('button', { name: 'Reading' });

        fireEvent.keyDown(screen.getByRole('button', { name: 'Reading' }), { key: 'Escape' });

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Reading' })).toBeNull());
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Board mark' }));
    });

    it('saves icon, color and style with the form and discards them on cancel', async () => {
        const onSave = jest.fn();
        const { rerender } = renderEditor(<Harness onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        await screen.findByRole('button', { name: 'Reading' });
        fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
        fireEvent.click(screen.getByRole('button', { name: 'Use color #f2d600' }));
        fireEvent.click(screen.getByRole('button', { name: 'Left stripe' }));

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: 'Work',
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'stripe',
                })
            )
        );

        // Reopening an unconfigured board starts from its saved (empty) marks,
        // not from the cancelled draft.
        rerender(<Harness visible={false} />);
        rerender(<Harness visible={true} />);
        expect(screen.getByRole('button', { name: 'Board mark' })).toBeTruthy();
    });

    it('fills an empty palette slot, auto-selects its colour and commits the slot on save', async () => {
        const onSave = jest.fn();
        const { rerender } = renderEditor(<PaletteHarness onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        await fillSlot(11, 'ABCDEF');

        expect(
            screen.getByRole('button', { name: 'Edit color #abcdef' }).getAttribute('aria-pressed')
        ).toBe('true');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Work', color: '#abcdef' })
            )
        );

        // Reopening shows the slot was committed to the shared palette.
        rerender(<PaletteHarness visible={false} onSave={onSave} />);
        rerender(<PaletteHarness visible={true} onSave={onSave} />);
        openPanel();
        expect(await screen.findByRole('button', { name: 'Use color #abcdef' })).toBeTruthy();
    });

    it('commits palette drafts when a new board is created', async () => {
        const onSave = jest.fn();
        const { rerender } = renderEditor(<PaletteHarness isCreating onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'New board' },
        });

        openPanel();
        await fillSlot(11, 'abcdef');
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Create' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'New board', color: '#abcdef' })
            )
        );

        rerender(<PaletteHarness visible={false} isCreating onSave={onSave} />);
        rerender(<PaletteHarness visible={true} isCreating onSave={onSave} />);
        openPanel();
        expect(await screen.findByRole('button', { name: 'Use color #abcdef' })).toBeTruthy();
    });

    it('keeps palette edits as drafts and discards them when the dialog closes without saving', async () => {
        const { rerender } = renderEditor(<PaletteHarness />);

        openPanel();
        await fillSlot(11, 'abcdef');

        rerender(<PaletteHarness visible={false} />);
        rerender(<PaletteHarness visible={true} />);

        openPanel();
        await screen.findByRole('button', { name: 'Reading' });
        expect(screen.getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Edit color #abcdef' })).toBeNull();
    });

    it('edits the selected palette slot and updates the board colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        const { rerender } = renderEditor(
            <PaletteHarness color="#abcdef" initialPalette={palette} onSave={onSave} />
        );
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        const selected = screen.getByRole('button', { name: 'Edit color #abcdef' });
        expect(selected.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(selected);

        const panel = await screen.findByRole('group', { name: 'Color slot 11' });
        const box = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(box, { target: { value: '654321' } });
        fireEvent.blur(box);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#654321' }))
        );

        rerender(
            <PaletteHarness
                visible={false}
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
            />
        );
        rerender(
            <PaletteHarness
                visible={true}
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
            />
        );
        openPanel();
        expect(await screen.findByRole('button', { name: 'Use color #654321' })).toBeTruthy();
    });

    it('clears a selected extra slot while keeping the pending board colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        renderEditor(<Harness color="#abcdef" boardColorPalette={palette} onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        fireEvent.click(screen.getByRole('button', { name: 'Edit color #abcdef' }));
        const panel = await screen.findByRole('group', { name: 'Color slot 11' });
        fireEvent.click(within(panel).getByRole('button', { name: 'Clear color' }));

        expect(screen.getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Edit color #abcdef' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Default' }).getAttribute('aria-pressed')).toBe(
            'false'
        );

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#abcdef' }))
        );
    });

    it('restores a factory slot and follows it as the pending colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[1] = '#123456';
        renderEditor(<Harness color="#123456" boardColorPalette={palette} onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        fireEvent.click(screen.getByRole('button', { name: 'Edit color #123456' }));
        const panel = await screen.findByRole('group', { name: 'Color slot 2' });
        fireEvent.click(within(panel).getByRole('button', { name: 'Restore default' }));

        expect(
            screen.getByRole('button', { name: 'Edit color #f2d600' }).getAttribute('aria-pressed')
        ).toBe('true');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#f2d600' }))
        );
    });

    it('seeds the panel from the board marks and clears them via the panel', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness icon="code" color="#eb5a46" colorStyle="tint" onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        expect(screen.getByRole('button', { name: 'Board mark · Code' })).toBeTruthy();
        openPanel('Board mark · Code');
        await screen.findByRole('button', { name: 'Code' });
        expect(screen.getByRole('button', { name: 'Code' }).getAttribute('aria-pressed')).toBe(
            'true'
        );
        expect(
            screen.getByRole('button', { name: 'Edit color #eb5a46' }).getAttribute('aria-pressed')
        ).toBe('true');
        expect(
            screen.getByRole('button', { name: 'Tint background' }).getAttribute('aria-pressed')
        ).toBe('true');

        fireEvent.click(screen.getByRole('button', { name: 'No icon' }));
        fireEvent.click(screen.getByRole('button', { name: 'Default' }));
        fireEvent.click(screen.getByRole('button', { name: 'No style' }));
        expect(screen.getByRole('button', { name: 'Board mark' })).toBeTruthy();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() => {
            const saved = onSave.mock.calls[0][0];
            expect(saved.icon).toBeUndefined();
            expect(saved.color).toBeUndefined();
            expect(saved.colorStyle).toBeUndefined();
        });
    });
});
