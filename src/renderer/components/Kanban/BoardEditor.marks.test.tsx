import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Form } from 'antd';
import { EditKanbanForm } from './BoardEditor';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { LABEL_COLORS } from './Card/labelPalette';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';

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
    onPaletteCommit?: jest.Mock;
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
            onBoardColorPaletteChange={(next) => {
                props.onPaletteCommit?.(next);
                setPalette(next);
            }}
        />
    );
};

describe('EditKanbanForm board mark', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    const openPanelFrom = async (trigger: HTMLElement) => {
        fireEvent.click(trigger);
        return screen.findByRole('dialog', { name: 'Board mark' });
    };

    const panelButton = (dialog: HTMLElement, name: string | RegExp) =>
        within(dialog).getByRole('button', { name });

    const fillSlot = async (dialog: HTMLElement, slot: number, hex: string) => {
        fireEvent.click(panelButton(dialog, `Add color ${slot}`));
        const panel = await screen.findByRole('group', { name: `Color slot ${slot}` });
        const box = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(box, { target: { value: hex } });
        fireEvent.blur(box);
    };

    it('shows one trigger left of the name field and opens the single mark panel focused', async () => {
        renderEditor(<Harness />);

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const name = screen.getByRole('textbox', { name: 'Name' });
        // The trigger precedes the name input in the name row.
        expect(
            trigger.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        const dialog = await openPanelFrom(trigger);

        expect(document.activeElement).toBe(dialog);
        expect(screen.getAllByRole('dialog', { name: 'Board mark' })).toHaveLength(1);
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

    it('keeps the panel open while choosing an icon and updates the trigger name', async () => {
        renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const triggerRow = trigger.parentElement as HTMLElement;
        const dialog = await openPanelFrom(trigger);

        const reading = panelButton(dialog, 'Reading');
        fireEvent.click(reading);

        expect(
            within(triggerRow).getByRole('button', { name: 'Board mark · Reading' })
        ).toBeTruthy();
        expect(reading.getAttribute('aria-pressed')).toBe('true');
        expect(dialog.contains(reading)).toBe(true);
    });

    it('keeps the panel open while choosing a color and a style and marks them pressed', async () => {
        renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);

        const colorAndStyle = within(dialog).getAllByRole('button', {
            name: /^(Use color #f2d600|Left stripe)$/,
        });
        expect(colorAndStyle).toHaveLength(2);
        const [colorDot, stripe] = colorAndStyle;
        fireEvent.click(colorDot);
        expect(panelButton(dialog, 'Edit color #f2d600').getAttribute('aria-pressed')).toBe('true');

        fireEvent.click(stripe);
        expect(stripe.getAttribute('aria-pressed')).toBe('true');
        // Still open after both picks.
        expect(dialog.contains(stripe)).toBe(true);
    });

    it('closes on Escape and returns focus to the trigger', async () => {
        renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);

        fireEvent.keyDown(dialog, { key: 'Escape' });

        await waitFor(() =>
            expect(screen.queryByRole('dialog', { name: 'Board mark' })).toBeNull()
        );
        expect(document.activeElement).toBe(trigger);
    });

    it('saves the chosen icon, color and style with the form', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness onSave={onSave} />);
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        const controls = within(dialog).getAllByRole('button', {
            name: /^(Reading|Use color #f2d600|Left stripe)$/,
        });
        expect(controls).toHaveLength(3);
        const [reading, colorDot, stripe] = controls;
        fireEvent.click(reading);
        fireEvent.click(colorDot);
        fireEvent.click(stripe);

        await act(async () => {
            fireEvent.click(save);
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
    });

    it('discards mark drafts when the dialog closes without saving', async () => {
        const { rerender } = renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const triggerRow = trigger.parentElement as HTMLElement;
        const dialog = await openPanelFrom(trigger);
        const draftControls = within(dialog).getAllByRole('button', {
            name: /^(Reading|Use color #f2d600|Left stripe)$/,
        });
        expect(draftControls).toHaveLength(3);
        draftControls.forEach((control) => fireEvent.click(control));

        // Reopening an unconfigured board starts from its saved (empty) marks,
        // not from the cancelled draft.
        rerender(<Harness visible={false} />);
        rerender(<Harness visible={true} />);
        expect(within(triggerRow).getByRole('button', { name: 'Board mark' })).toBeTruthy();
    });

    it('fills an empty palette slot and commits the slot on save', async () => {
        const onSave = jest.fn();
        const onPaletteCommit = jest.fn();
        renderEditor(<PaletteHarness onSave={onSave} onPaletteCommit={onPaletteCommit} />);
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        await fillSlot(dialog, 11, 'ABCDEF');

        await act(async () => {
            fireEvent.click(save);
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Work', color: '#abcdef' })
            )
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#abcdef');
    });

    it('commits palette drafts when a new board is created', async () => {
        const onSave = jest.fn();
        const onPaletteCommit = jest.fn();
        renderEditor(
            <PaletteHarness isCreating onSave={onSave} onPaletteCommit={onPaletteCommit} />
        );
        const name = screen.getByRole('textbox', { name: 'Name' });
        const create = screen.getByRole('button', { name: 'Create' });
        fireEvent.change(name, { target: { value: 'New board' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        await fillSlot(dialog, 11, 'abcdef');
        await act(async () => {
            fireEvent.click(create);
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'New board', color: '#abcdef' })
            )
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#abcdef');
    });

    it('keeps palette edits as drafts and discards them when the dialog closes without saving', async () => {
        const { rerender } = renderEditor(<PaletteHarness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        await fillSlot(dialog, 11, 'abcdef');

        rerender(<PaletteHarness visible={false} />);
        rerender(<PaletteHarness visible={true} />);

        const reopened = await openPanelFrom(screen.getByRole('button', { name: 'Board mark' }));
        const slots = within(reopened).getAllByRole('button', {
            name: /^(Add color 11|Edit color #abcdef)$/,
        });
        expect(slots.map((slot) => slot.getAttribute('aria-label'))).toEqual(['Add color 11']);
    });

    it('edits the selected palette slot and updates the board colour', async () => {
        const onSave = jest.fn();
        const onPaletteCommit = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        renderEditor(
            <PaletteHarness
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        const selected = panelButton(dialog, 'Edit color #abcdef');
        expect(selected.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(selected);

        const panel = await screen.findByRole('group', { name: 'Color slot 11' });
        const box = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(box, { target: { value: '654321' } });
        fireEvent.blur(box);

        await act(async () => {
            fireEvent.click(save);
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#654321' }))
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#654321');
    });

    it('clears a selected extra slot while keeping the pending board colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        renderEditor(<Harness color="#abcdef" boardColorPalette={palette} onSave={onSave} />);
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        fireEvent.click(panelButton(dialog, 'Edit color #abcdef'));
        const panel = await screen.findByRole('group', { name: 'Color slot 11' });
        fireEvent.click(panelButton(panel, 'Clear color'));

        await act(async () => {
            fireEvent.click(save);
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
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const dialog = await openPanelFrom(trigger);
        fireEvent.click(panelButton(dialog, 'Edit color #123456'));
        const panel = await screen.findByRole('group', { name: 'Color slot 2' });
        fireEvent.click(panelButton(panel, 'Restore default'));

        await act(async () => {
            fireEvent.click(save);
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#f2d600' }))
        );
    });

    it('seeds the panel from the board marks and clears them via the panel', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness icon="code" color="#eb5a46" colorStyle="tint" onSave={onSave} />);
        const name = screen.getByRole('textbox', { name: 'Name' });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const trigger = screen.getByRole('button', { name: 'Board mark · Code' });
        const triggerRow = trigger.parentElement as HTMLElement;
        const dialog = await openPanelFrom(trigger);

        const clearButtons = within(dialog).getAllByRole('button', {
            name: /^(No icon|Default|No style)$/,
        });
        expect(clearButtons).toHaveLength(3);
        clearButtons.forEach((control) => fireEvent.click(control));
        expect(within(triggerRow).getByRole('button', { name: 'Board mark' })).toBeTruthy();

        await act(async () => {
            fireEvent.click(save);
        });
        await waitFor(() => {
            const saved = onSave.mock.calls[0][0];
            expect(saved.icon).toBeUndefined();
            expect(saved.color).toBeUndefined();
            expect(saved.colorStyle).toBeUndefined();
        });
    });
});
