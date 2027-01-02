/**
 * Regression: the suggestion dropdown builds each Option with a colored
 * `<SuggestionChip>` element as its children, while antd's AutoComplete
 * defaults `optionLabelProp` to `'children'` (antd auto-complete/index.js
 * defaultProps). rc-select then resolves the combobox's `inputValue` from that
 * prop in two places -- `getInputValueForCombobox` on every controlled-value
 * update (Select.js getDerivedStateFromProps) and `getPropValue(item,
 * optionLabelProp)` right after a selection (Select.js onMenuSelect) -- so the
 * React element itself landed in the input, rendering "[object Object]" and
 * making SelectTrigger/DropdownMenu warn that `inputValue` must be a string.
 *
 * The editor pins `optionLabelProp="value"` (the plain label name) on both
 * AutoComplete rows. antd's own combobox fallback would do the same
 * (`optionLabelProp = optionLabelProp || 'value'` in select/index.js, with the
 * comment "children 带 dom 结构时，无法填入输入框") if the AutoComplete default
 * did not shadow it.
 */
import * as React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { POPUP_CONTAINER_ID } from '../../popupLayer';
import { LabelEditor } from './LabelEditor';
import { LABEL_COLORS } from './labelPalette';

describe('LabelEditor suggestion input value', () => {
    let container: HTMLDivElement;
    let errors: string[];
    let onChange: jest.Mock;

    const SUGGESTIONS = [
        { name: 'bug', color: '#eb5a46' },
        { name: 'feature', color: '#61bd4f' },
    ];

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        // Application renders this layer inside the Content div (opacity:
        // contentOpacity); every overlay that should fade with the page mounts
        // here (popupLayer.ts). LabelEditor must resolve it too.
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);

        errors = [];
        jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
            errors.push(args.map(String).join(' '));
        });
        onChange = jest.fn();

        render(<LabelEditor labels={[]} onChange={onChange} suggestions={SUGGESTIONS} />, {
            container,
        });
    });

    afterEach(() => {
        cleanup();
        container.remove();
        document.body.innerHTML = '';
        (console.error as jest.Mock).mockRestore();
    });

    const nameInput = () =>
        within(container).getByRole('combobox', { name: 'Label name' }) as HTMLInputElement;

    const type = (value: string) => {
        fireEvent.change(nameInput(), { target: { value } });
    };

    /** The propType warnings this fix targets name `inputValue` explicitly. */
    const inputValueWarnings = () => errors.filter((message) => message.includes('inputValue'));

    it('keeps the plain label name in the input when the text matches a suggestion exactly', () => {
        // Typing the full name fires the controlled-value path: rc-select's
        // getDerivedStateFromProps resolves inputValue from the matching
        // option's label.
        type('bug');
        expect(nameInput().value).toBe('bug');
        expect(inputValueWarnings()).toEqual([]);
    });

    it('commits the picked suggestion as a plain name and clears the input', () => {
        // A pick is a direct commit now (see "direct commit on suggestion
        // pick" below): the regression this test guards -- the SuggestionChip
        // element leaking into the input as "[object Object]" -- now shows up
        // in the committed label instead, so assert on the onChange payload.
        type('bu');
        const option = screen.getByRole('option', { name: 'bug' });

        fireEvent.click(option);

        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#eb5a46' }]);
        expect(inputValueWarnings()).toEqual([]);
        // Committed, not just filled: the input starts over empty.
        expect(nameInput().value).toBe('');
    });

    it('mounts the dropdown in the shared popup layer, not on <body>', () => {
        // rc-trigger's default container is document.body, which sits outside
        // the Content layer's opacity -- the dropdown would stay fully opaque
        // while the page fades.
        type('bu');
        const listbox = screen.getByRole('listbox');

        expect(document.getElementById(POPUP_CONTAINER_ID)!.contains(listbox)).toBe(true);
    });
});

describe('LabelEditor chip editing', () => {
    let container: HTMLDivElement;
    let onChange: jest.Mock;

    const LABELS = [{ name: 'bug', color: '#eb5a46' }];
    const SUGGESTIONS = [{ name: 'bug', color: '#eb5a46' }];

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);
        onChange = jest.fn();

        render(<LabelEditor labels={LABELS} onChange={onChange} suggestions={SUGGESTIONS} />, {
            container,
        });
    });

    afterEach(() => {
        cleanup();
        container.remove();
        document.body.innerHTML = '';
    });

    const chipName = () => within(container).getByText('bug');
    const chipRemove = () => within(container).getByRole('button', { name: 'Remove label' });
    const popupLayer = () => document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;
    const editNameInput = () =>
        within(popupLayer()).getByRole('combobox', { name: 'Label name' }) as HTMLInputElement;

    it('opens the edit popover from the chip, prefilled with the label', () => {
        fireEvent.click(chipName());

        // The popup renders into the shared popup layer (getPopupContainer).
        const editInput = editNameInput();
        expect(editInput.value).toBe('bug');
        // The field takes focus after commit (see the editPanelRef effect):
        // typing can start right away.
        expect(document.activeElement).toBe(editInput);
    });

    it('removes the label from the cross without opening the popover', () => {
        fireEvent.click(chipRemove());

        expect(onChange).toHaveBeenCalledWith([]);
        // The cross stops propagation, so the Popover trigger's own click
        // (which would open the editor) must not have fired: no name field
        // exists in the popup layer.
        expect(within(popupLayer()).queryByRole('combobox')).toBeNull();
    });

    it('saves an edited name through the popover OK button', () => {
        fireEvent.click(chipName());
        const editInput = editNameInput();
        fireEvent.change(editInput, { target: { value: 'defect' } });

        fireEvent.click(within(popupLayer()).getByRole('button', { name: 'OK' }));

        expect(onChange).toHaveBeenCalledWith([{ name: 'defect', color: '#eb5a46' }]);
    });
});

/**
 * A suggestion pick (click, or Enter while its chip is highlighted) commits
 * the label directly -- it no longer only fills the input. The Enter path
 * needs the guard in hasHighlightedSuggestion: antd Input's onPressEnter runs
 * BEFORE rc-select's own keydown, so without the guard one keypress would
 * commit the half-typed text AND the picked suggestion.
 */
describe('LabelEditor direct commit on suggestion pick', () => {
    let container: HTMLDivElement;
    let onChange: jest.Mock;

    const SUGGESTIONS = [
        { name: 'bug', color: '#eb5a46' },
        { name: 'feature', color: '#61bd4f' },
    ];

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);
        onChange = jest.fn();

        render(<LabelEditor labels={[]} onChange={onChange} suggestions={SUGGESTIONS} />, {
            container,
        });
    });

    afterEach(() => {
        cleanup();
        container.remove();
        document.body.innerHTML = '';
    });

    const nameInput = () =>
        within(container).getByRole('combobox', { name: 'Label name' }) as HTMLInputElement;

    const type = (value: string) => {
        fireEvent.change(nameInput(), { target: { value } });
    };

    const suggestionItem = (name: string) => screen.getByRole('option', { name });

    it('Enter on a hovered suggestion adds it once, not the half-typed text', () => {
        type('bu');
        const item = suggestionItem('bug');
        // Hover is what highlights a chip (rc-select clears the active key on
        // every input change) -- the same state as the user's "hover a
        // suggestion and press Enter".
        fireEvent.mouseEnter(item);

        fireEvent.keyDown(nameInput(), { key: 'Enter', keyCode: 13, which: 13 });

        // Exactly one commit, and it is the full suggestion -- not 'bu'.
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#eb5a46' }]);
    });

    it('bare Enter with no highlighted suggestion still commits the typed text', () => {
        // 'brand-new' matches no suggestion: nothing can be highlighted, so
        // the typed name goes through the regular add path.
        type('brand-new');

        fireEvent.keyDown(nameInput(), { key: 'Enter', keyCode: 13, which: 13 });

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith([{ name: 'brand-new', color: '#61bd4f' }]);
    });

    it('picking a suggestion in the edit popover saves the rename immediately', () => {
        render(
            <LabelEditor
                labels={[{ name: 'bug', color: '#eb5a46' }]}
                onChange={onChange}
                suggestions={SUGGESTIONS}
            />,
            { container }
        );
        fireEvent.click(within(container).getByText('bug'));

        const editInput = within(
            document.getElementById(POPUP_CONTAINER_ID) as HTMLElement
        ).getByRole('combobox', { name: 'Label name' });
        fireEvent.change(editInput, { target: { value: 'feature' } });

        fireEvent.click(suggestionItem('feature'));

        // The picked name replaces the edited label with the board color --
        // no OK press needed.
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith([{ name: 'feature', color: '#61bd4f' }]);
    });
});

/**
 * The ten dots are an editable, shared palette: a first click selects a slot's
 * colour, a second click on that same dot opens the slot's colour panel. The
 * panel is controlled by the settings store in production, so the harness
 * feeds `onPaletteChange` back in -- asserting only that the callback fired
 * would miss whether the panel's own change actually reached the label.
 */
describe('LabelEditor editable palette', () => {
    const PALETTE = [
        '#111111',
        '#222222',
        '#333333',
        '#444444',
        '#555555',
        '#666666',
        '#777777',
        '#888888',
        '#999999',
        '#aaaaaa',
        null,
        null,
        null,
        null,
        null,
    ];

    let container: HTMLDivElement;
    let onChange: jest.Mock;
    let onPaletteChange: jest.Mock;

    const popupLayer = () => document.getElementById(POPUP_CONTAINER_ID) as HTMLElement;

    const Harness: React.FC<{ labels?: { name: string; color: string }[] }> = ({ labels = [] }) => {
        const [palette, setPalette] = React.useState<Array<string | null>>(PALETTE);
        return (
            <LabelEditor
                labels={labels}
                onChange={onChange}
                suggestions={[]}
                palette={palette}
                onPaletteChange={(next) => {
                    onPaletteChange(next);
                    setPalette(next);
                }}
            />
        );
    };

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        const layer = document.createElement('div');
        layer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(layer);
        onChange = jest.fn();
        onPaletteChange = jest.fn();
    });

    afterEach(() => {
        cleanup();
        container.remove();
        document.body.innerHTML = '';
    });

    const nameInput = () =>
        within(container).getByRole('combobox', { name: 'Label name' }) as HTMLInputElement;

    // The button's accessible name is its icon label plus its text ("plus
    // Add"); match the visible text at the end, not the icon.
    const addButton = () => within(container).getByRole('button', { name: /Add$/ });

    const slotPanel = (name: string) => within(popupLayer()).getByRole('group', { name });

    it('selects a colour on the first click without opening the slot panel', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Use color #222222' }));

        expect(within(popupLayer()).queryByRole('group')).toBeNull();
        fireEvent.change(nameInput(), { target: { value: 'bug' } });
        fireEvent.click(addButton());

        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#222222' }]);
    });

    it('opens the slot panel when the selected dot is clicked again', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Use color #222222' }));
        fireEvent.click(within(container).getByRole('button', { name: 'Edit color #222222' }));

        const panel = slotPanel('Color slot 2');
        const input = within(panel).getByRole('textbox') as HTMLInputElement;
        expect(input.value).toBe('222222');
        expect(document.activeElement).toBe(input);
    });

    it('selects and then opens the panel with the keyboard', () => {
        render(<Harness />, { container });
        const dot = within(container).getByRole('button', { name: 'Use color #222222' });

        // Regression: pressable() forwards Enter/Space to click(). Selecting
        // the slot wraps the dot in a Hint, which remounts it, so the focus has
        // to be moved to the new node before the second keypress can open the
        // panel.
        fireEvent.keyDown(dot, { key: 'Enter', keyCode: 13 });

        const selected = within(container).getByRole('button', { name: 'Edit color #222222' });
        expect(document.activeElement).toBe(selected);

        fireEvent.keyDown(selected, { key: 'Enter', keyCode: 13 });

        expect(slotPanel('Color slot 2')).toBeTruthy();
    });

    it('closes the slot panel on Esc, restores focus and leaves the label editor open', () => {
        render(<Harness labels={[{ name: 'bug', color: '#111111' }]} />, { container });
        fireEvent.click(within(container).getByText('bug'));
        const editInput = within(popupLayer()).getByRole('combobox', { name: 'Label name' });

        const layer = popupLayer();
        const dot = within(layer).getByRole('button', { name: 'Edit color #111111' });
        fireEvent.click(dot);

        const panel = slotPanel('Color slot 1');
        const colorInput = within(panel).getByRole('textbox') as HTMLInputElement;
        expect(document.activeElement).toBe(colorInput);

        fireEvent.keyDown(colorInput, { key: 'Escape', keyCode: 27 });

        expect(within(layer).queryByRole('group')).toBeNull();
        // Regression: the Esc belongs to the slot panel. Without the panel's
        // stopPropagation the label popover's own Esc handler closes the
        // whole editor.
        expect(within(layer).getByRole('combobox', { name: 'Label name' })).toBe(editInput);
        expect(document.activeElement).toBe(dot);
    });

    it('saves the edited slot colour instead of the previous hex', () => {
        render(<Harness />, { container });

        const dot = within(container).getByRole('button', { name: 'Use color #222222' });
        fireEvent.click(dot);
        fireEvent.click(within(container).getByRole('button', { name: 'Edit color #222222' }));

        const panel = slotPanel('Color slot 2');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);

        fireEvent.change(nameInput(), { target: { value: 'bug' } });
        fireEvent.click(addButton());

        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#abcdef' }]);
    });

    it('edits the fourth factory slot from the label popover and shows the new colour on the dot', () => {
        render(<Harness labels={[{ name: 'bug', color: '#444444' }]} />, { container });
        fireEvent.click(within(container).getByText('bug'));

        const popup = popupLayer();
        fireEvent.click(
            within(popup).getByRole('button', { name: 'Edit color #444444', pressed: true })
        );

        const panel = slotPanel('Color slot 4');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        expect(hex.value).toBe('444444');
        fireEvent.change(hex, { target: { value: '123456' } });
        fireEvent.blur(hex);

        const last = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect({ slot2: last[2], slot3: last[3], slot4: last[4] }).toEqual({
            slot2: '#333333',
            slot3: '#123456',
            slot4: '#555555',
        });
        const dot = within(popup).getByRole('button', {
            name: 'Edit color #123456',
            pressed: true,
        });
        expect(dot.getAttribute('aria-pressed')).toBe('true');
        // A palette edit is a palette draft; the label itself is untouched.
        expect(onChange).not.toHaveBeenCalled();
    });

    it('follows an external palette change on the selected dot', () => {
        const initial = LABEL_COLORS.slice();
        const { rerender } = render(
            <LabelEditor
                labels={[{ name: 'bug', color: '#eb5a46' }]}
                onChange={onChange}
                suggestions={[]}
                palette={initial}
                onPaletteChange={onPaletteChange}
            />,
            { container }
        );
        fireEvent.click(within(container).getByText('bug'));
        expect(
            within(popupLayer()).getByRole('button', { name: 'Edit color #eb5a46', pressed: true })
        ).toBeTruthy();

        const next = initial.slice();
        next[3] = '#abcdef';
        rerender(
            <LabelEditor
                labels={[{ name: 'bug', color: '#eb5a46' }]}
                onChange={onChange}
                suggestions={[]}
                palette={next}
                onPaletteChange={onPaletteChange}
            />
        );

        expect(
            within(popupLayer()).getByRole('button', { name: 'Edit color #abcdef', pressed: true })
        ).toBeTruthy();
    });

    it('resets only the slot being edited', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Use color #222222' }));
        fireEvent.click(within(container).getByRole('button', { name: 'Edit color #222222' }));

        const panel = slotPanel('Color slot 2');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);
        fireEvent.click(within(panel).getByRole('button', { name: 'Restore default' }));

        const last = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect({ slot0: last[0], slot1: last[1], slot2: last[2] }).toEqual({
            slot0: '#111111',
            slot1: LABEL_COLORS[1],
            slot2: '#333333',
        });
    });

    it('opens the picker for an empty slot on the first click', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Add color 11' }));

        expect(slotPanel('Color slot 11')).toBeTruthy();
    });

    it('fills an empty slot and clears it back to empty', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Add color 11' }));
        const panel = slotPanel('Color slot 11');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);

        const filled = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect({ slot10: filled[10] }).toEqual({ slot10: '#abcdef' });

        fireEvent.click(
            within(slotPanel('Color slot 11')).getByRole('button', { name: 'Clear color' })
        );

        const cleared = onPaletteChange.mock.calls[onPaletteChange.mock.calls.length - 1][0];
        expect({ slot10: cleared[10] }).toEqual({ slot10: null });
        // Nothing is left to edit, so clearing closes the panel.
        expect(within(popupLayer()).queryByRole('group')).toBeNull();
    });

    it('returns focus to the empty slot after clearing it', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Add color 11' }));
        const panel = slotPanel('Color slot 11');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);
        fireEvent.click(
            within(slotPanel('Color slot 11')).getByRole('button', { name: 'Clear color' })
        );

        // Regression: clearing turns the filled dot back into an EmptyDot, so
        // the node that opened the panel is gone. Returning focus to the old
        // node silently dropped it to <body>; it has to follow the new one.
        const empty = within(container).getByRole('button', { name: 'Add color 11' });
        expect(document.activeElement).toBe(empty);
    });

    it('selects the colour of a freshly filled extra slot automatically', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Add color 11' }));
        const panel = slotPanel('Color slot 11');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);

        const dot = within(container).getByRole('button', { name: 'Edit color #abcdef' });
        expect(dot.getAttribute('aria-pressed')).toBe('true');

        fireEvent.change(nameInput(), { target: { value: 'bug' } });
        fireEvent.click(addButton());
        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#abcdef' }]);
    });

    it('keeps the pending colour but drops the highlight when a selected extra slot is cleared', () => {
        render(<Harness />, { container });

        fireEvent.click(within(container).getByRole('button', { name: 'Add color 11' }));
        const panel = slotPanel('Color slot 11');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);
        expect(within(container).getByRole('button', { name: 'Edit color #abcdef' })).toBeTruthy();

        fireEvent.click(
            within(slotPanel('Color slot 11')).getByRole('button', { name: 'Clear color' })
        );

        // The slot is empty again and nothing is highlighted, but the pending
        // colour stays the one that was typed before the slot was cleared.
        expect(within(container).getByRole('button', { name: 'Add color 11' })).toBeTruthy();
        expect(within(container).queryByRole('button', { name: 'Edit color #abcdef' })).toBeNull();

        fireEvent.change(nameInput(), { target: { value: 'bug' } });
        fireEvent.click(addButton());
        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#abcdef' }]);
    });

    it('auto-selects the colour filled into an empty slot while editing a label', () => {
        render(<Harness labels={[{ name: 'bug', color: '#222222' }]} />, { container });
        fireEvent.click(within(container).getByText('bug'));

        const popup = popupLayer();
        fireEvent.click(within(popup).getByRole('button', { name: 'Add color 11' }));
        const panel = slotPanel('Color slot 11');
        const hex = within(panel).getByRole('textbox') as HTMLInputElement;
        fireEvent.change(hex, { target: { value: 'abcdef' } });
        fireEvent.blur(hex);

        const dot = within(popup).getByRole('button', { name: 'Edit color #abcdef' });
        expect(dot.getAttribute('aria-pressed')).toBe('true');

        fireEvent.click(within(popup).getByRole('button', { name: 'OK' }));
        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#abcdef' }]);
    });

    it('keeps the pending colour when a different slot changes', () => {
        const { rerender } = render(
            <LabelEditor
                labels={[]}
                onChange={onChange}
                suggestions={[]}
                palette={PALETTE}
                onPaletteChange={onPaletteChange}
            />,
            { container }
        );

        fireEvent.click(within(container).getByRole('button', { name: 'Use color #222222' }));
        expect(onChange).not.toHaveBeenCalled();

        const next = PALETTE.slice();
        next[5] = '#abcdef';
        rerender(
            <LabelEditor
                labels={[]}
                onChange={onChange}
                suggestions={[]}
                palette={next}
                onPaletteChange={onPaletteChange}
            />
        );

        fireEvent.change(nameInput(), { target: { value: 'bug' } });
        fireEvent.click(addButton());

        // A palette change never rewrites existing labels by itself.
        expect(onChange).toHaveBeenCalledWith([{ name: 'bug', color: '#222222' }]);
    });
});
