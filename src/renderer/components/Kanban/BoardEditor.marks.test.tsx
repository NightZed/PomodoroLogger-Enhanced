import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { Form } from 'antd';
import { EditKanbanForm } from './BoardEditor';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
import {
    ensurePopupLayer,
    FACTORY_PALETTE,
    fillPaletteSlot,
    MARK_DRAFT_CHOICES,
    popupLayer,
} from './MarkPanel.testSupport';

const FeedbackProviders = ({ children }: { children: React.ReactNode }) => (
    <AntdApp>
        <FeedbackContextBridge />
        {children}
    </AntdApp>
);

/** Renders the editor into the production-like popup layer so queries can stay local. */
const renderEditor = (ui: React.ReactElement) => {
    ensurePopupLayer();
    return render(ui, { wrapper: FeedbackProviders });
};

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

const mainDialog = (title: 'Edit' | 'Create a new board' = 'Edit'): HTMLElement =>
    within(popupLayer()).getByRole('dialog', { name: title });

const openPanelFrom = async (trigger: HTMLElement): Promise<HTMLElement> => {
    fireEvent.click(trigger);
    return within(popupLayer()).findByRole('dialog', { name: 'Board mark' });
};

const panelButton = (panel: HTMLElement, name: string | RegExp) =>
    within(panel).getByRole('button', { name });

/**
 * Reads the mark trigger and the footer action in one role query over the
 * editor dialog; repeated named queries over the same dialog recompute the
 * accessible names of every button in it.
 */
const editorControls = (dialog: HTMLElement, action: 'Save' | 'Create') => {
    const buttons = within(dialog).getAllByRole('button', {
        name: new RegExp(`^(Board mark.*|${action})$`),
    });
    const trigger = buttons.find((button) =>
        (button.getAttribute('aria-label') ?? '').startsWith('Board mark')
    );
    const actionButton = buttons.find((button) => (button.textContent ?? '').trim() === action);
    if (!trigger || !actionButton) {
        throw new Error(`Missing Board mark trigger or ${action} button`);
    }
    return { trigger, actionButton };
};

const clickButton = async (button: HTMLElement) => {
    await act(async () => {
        fireEvent.click(button);
    });
};

/** Maps the matched panel buttons by their accessible label / visible text. */
const buttonsByName = (container: HTMLElement, pattern: RegExp) => {
    const map = new Map<string, HTMLElement>();
    for (const button of within(container).getAllByRole('button', { name: pattern })) {
        const name = button.getAttribute('aria-label') ?? (button.textContent ?? '').trim();
        map.set(name, button);
    }
    return map;
};

const requireButton = (buttons: Map<string, HTMLElement>, name: string): HTMLElement => {
    const found = buttons.get(name);
    if (!found) {
        throw new Error(`Missing button named ${name}`);
    }
    return found;
};

describe('EditKanbanForm board mark', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it('shows one trigger left of the name field and opens the single mark panel focused', async () => {
        renderEditor(<Harness />);
        const dialog = mainDialog();

        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        // The trigger precedes the name input in the name row.
        expect(
            trigger.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        const panel = await openPanelFrom(trigger);

        expect(document.activeElement).toBe(panel);
        expect(within(popupLayer()).getAllByRole('dialog', { name: 'Board mark' })).toHaveLength(1);
    });

    it('previews the derived default color and the picked color within the readable band', () => {
        const first = renderEditor(<Harness icon="code" />);
        const defaultTrigger = within(mainDialog()).getByRole('button', {
            name: 'Board mark · Code',
        });
        const defaultShown = getComputedStyle(
            within(defaultTrigger).getByRole('img', { hidden: true })
        ).color;
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(defaultShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        first.unmount();

        renderEditor(<Harness icon="code" color="#f2d600" />);
        const markedTrigger = within(mainDialog()).getByRole('button', {
            name: 'Board mark · Code',
        });
        const pickedShown = getComputedStyle(
            within(markedTrigger).getByRole('img', { hidden: true })
        ).color;
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(pickedShown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        expect(pickedShown).not.toBe(defaultShown);
    });

    it('keeps the panel open while choosing an icon and updates the trigger name', async () => {
        renderEditor(<Harness />);
        const dialog = mainDialog();
        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const panel = await openPanelFrom(trigger);

        const reading = panelButton(panel, 'Reading');
        fireEvent.click(reading);

        expect(within(dialog).getByRole('button', { name: 'Board mark · Reading' })).toBeTruthy();
        expect(reading.getAttribute('aria-pressed')).toBe('true');
        expect(within(popupLayer()).getByRole('dialog', { name: 'Board mark' })).toBe(panel);
    });

    it('keeps the panel open while choosing a color and a style and marks them pressed', async () => {
        renderEditor(<Harness />);
        const dialog = mainDialog();
        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const panel = await openPanelFrom(trigger);

        const [colorDot, stripe] = within(panel).getAllByRole('button', {
            name: /^(Use color #f2d600|Left stripe)$/,
        });
        expect([colorDot, stripe].every(Boolean)).toBe(true);
        fireEvent.click(colorDot);
        expect(panelButton(panel, 'Edit color #f2d600').getAttribute('aria-pressed')).toBe('true');
        expect(panelButton(panel, 'Default').getAttribute('aria-pressed')).toBe('false');

        fireEvent.click(stripe);
        expect(stripe.getAttribute('aria-pressed')).toBe('true');
        // Still open after both picks.
        expect(within(popupLayer()).getByRole('dialog', { name: 'Board mark' })).toBe(panel);
    });

    it('closes on Escape and returns focus to the trigger', async () => {
        renderEditor(<Harness />);
        const dialog = mainDialog();
        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const panel = await openPanelFrom(trigger);

        fireEvent.keyDown(panel, { key: 'Escape' });

        await waitFor(() =>
            expect(within(popupLayer()).queryByRole('dialog', { name: 'Board mark' })).toBeNull()
        );
        expect(document.activeElement).toBe(trigger);
    });

    it('saves the chosen icon, color and style with the form', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness onSave={onSave} />);
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        const controls = within(panel).getAllByRole('button', { name: MARK_DRAFT_CHOICES });
        expect(controls).toHaveLength(3);
        const [reading, colorDot, stripe] = controls;
        fireEvent.click(reading);
        fireEvent.click(colorDot);
        fireEvent.click(stripe);

        await clickButton(actionButton);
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
        const dialog = mainDialog();
        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const panel = await openPanelFrom(trigger);
        const draftControls = within(panel).getAllByRole('button', { name: MARK_DRAFT_CHOICES });
        expect(draftControls).toHaveLength(3);
        draftControls.forEach((control) => fireEvent.click(control));

        // Reopening an unconfigured board starts from its saved (empty) marks,
        // not from the cancelled draft.
        rerender(<Harness visible={false} />);
        rerender(<Harness visible={true} />);
        expect(within(dialog).getByRole('button', { name: 'Board mark' })).toBeTruthy();
    });

    it('fills an empty palette slot and commits the slot on save', async () => {
        const onSave = jest.fn();
        const onPaletteCommit = jest.fn();
        const { rerender } = renderEditor(
            <PaletteHarness onSave={onSave} onPaletteCommit={onPaletteCommit} />
        );
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        await fillPaletteSlot(panel, 11, 'ABCDEF');

        await clickButton(actionButton);
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Work', color: '#abcdef' })
            )
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#abcdef');

        // Reopening shows the slot was committed to the shared palette.
        rerender(
            <PaletteHarness visible={false} onSave={onSave} onPaletteCommit={onPaletteCommit} />
        );
        rerender(
            <PaletteHarness visible={true} onSave={onSave} onPaletteCommit={onPaletteCommit} />
        );
        const reopened = await openPanelFrom(trigger);
        expect(within(reopened).getByRole('button', { name: 'Use color #abcdef' })).toBeTruthy();
    });

    it('commits palette drafts when a new board is created', async () => {
        const onSave = jest.fn();
        const onPaletteCommit = jest.fn();
        const { rerender } = renderEditor(
            <PaletteHarness isCreating onSave={onSave} onPaletteCommit={onPaletteCommit} />
        );
        const dialog = mainDialog('Create a new board');
        const { trigger, actionButton } = editorControls(dialog, 'Create');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'New board' } });

        const panel = await openPanelFrom(trigger);
        await fillPaletteSlot(panel, 11, 'abcdef');
        await clickButton(actionButton);
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'New board', color: '#abcdef' })
            )
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#abcdef');

        rerender(
            <PaletteHarness
                visible={false}
                isCreating
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        rerender(
            <PaletteHarness
                visible={true}
                isCreating
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        const reopened = await openPanelFrom(trigger);
        expect(within(reopened).getByRole('button', { name: 'Use color #abcdef' })).toBeTruthy();
    });

    it('keeps palette edits as drafts and discards them when the dialog closes without saving', async () => {
        const { rerender } = renderEditor(<PaletteHarness />);
        const dialog = mainDialog();
        const trigger = within(dialog).getByRole('button', { name: 'Board mark' });
        const panel = await openPanelFrom(trigger);
        await fillPaletteSlot(panel, 11, 'abcdef');

        rerender(<PaletteHarness visible={false} />);
        rerender(<PaletteHarness visible={true} />);

        const reopened = await openPanelFrom(trigger);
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
        const { rerender } = renderEditor(
            <PaletteHarness
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        const selected = panelButton(panel, 'Edit color #abcdef');
        expect(selected.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(selected);

        const slot = await within(popupLayer()).findByRole('group', { name: 'Color slot 11' });
        const box = within(slot).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(box, { target: { value: '654321' } });
        fireEvent.blur(box);

        await clickButton(actionButton);
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#654321' }))
        );
        const committed = onPaletteCommit.mock.calls[onPaletteCommit.mock.calls.length - 1][0];
        expect(committed[10]).toBe('#654321');

        rerender(
            <PaletteHarness
                visible={false}
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        rerender(
            <PaletteHarness
                visible={true}
                color="#abcdef"
                initialPalette={palette}
                onSave={onSave}
                onPaletteCommit={onPaletteCommit}
            />
        );
        const reopened = await openPanelFrom(trigger);
        expect(within(reopened).getByRole('button', { name: 'Use color #654321' })).toBeTruthy();
    });

    it('clears a selected extra slot while keeping the pending board colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[10] = '#abcdef';
        renderEditor(<Harness color="#abcdef" boardColorPalette={palette} onSave={onSave} />);
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        fireEvent.click(panelButton(panel, 'Edit color #abcdef'));
        const slot = await within(popupLayer()).findByRole('group', { name: 'Color slot 11' });
        fireEvent.click(within(slot).getByRole('button', { name: 'Clear color' }));

        const afterClear = buttonsByName(panel, /^(Add color 11|Edit color #abcdef|Default)$/);
        expect(afterClear.has('Edit color #abcdef')).toBe(false);
        expect(requireButton(afterClear, 'Add color 11')).toBeTruthy();
        expect(requireButton(afterClear, 'Default').getAttribute('aria-pressed')).toBe('false');

        await clickButton(actionButton);
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#abcdef' }))
        );
    });

    it('restores a factory slot and follows it as the pending colour', async () => {
        const onSave = jest.fn();
        const palette = FACTORY_PALETTE.slice();
        palette[1] = '#123456';
        renderEditor(<Harness color="#123456" boardColorPalette={palette} onSave={onSave} />);
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        fireEvent.click(panelButton(panel, 'Edit color #123456'));
        const slot = await within(popupLayer()).findByRole('group', { name: 'Color slot 2' });
        fireEvent.click(within(slot).getByRole('button', { name: 'Restore default' }));
        expect(panelButton(panel, 'Edit color #f2d600').getAttribute('aria-pressed')).toBe('true');

        await clickButton(actionButton);
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#f2d600' }))
        );
    });

    it('seeds the panel from the board marks and clears them via the panel', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness icon="code" color="#eb5a46" colorStyle="tint" onSave={onSave} />);
        const dialog = mainDialog();
        const { trigger, actionButton } = editorControls(dialog, 'Save');
        const name = within(dialog).getByRole('textbox', { name: 'Name' });
        fireEvent.change(name, { target: { value: 'Work' } });

        const panel = await openPanelFrom(trigger);
        const controls = buttonsByName(
            panel,
            /^(Code|Edit color #eb5a46|Tint background|No icon|Default|No style)$/
        );
        expect(
            ['Code', 'Edit color #eb5a46', 'Tint background'].map((name) =>
                requireButton(controls, name).getAttribute('aria-pressed')
            )
        ).toEqual(['true', 'true', 'true']);

        fireEvent.click(requireButton(controls, 'No icon'));
        fireEvent.click(requireButton(controls, 'Default'));
        fireEvent.click(requireButton(controls, 'No style'));
        expect(within(dialog).getByRole('button', { name: 'Board mark' })).toBeTruthy();

        await clickButton(actionButton);
        await waitFor(() => {
            const saved = onSave.mock.calls[0][0];
            expect(saved.icon).toBeUndefined();
            expect(saved.color).toBeUndefined();
            expect(saved.colorStyle).toBeUndefined();
        });
    });
});
