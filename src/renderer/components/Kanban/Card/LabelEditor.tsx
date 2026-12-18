import React, { FC, useState } from 'react';
import styled, { createGlobalStyle } from 'styled-components';
import { AutoComplete, Button, ColorPicker, Input, Popover } from 'antd';
import { AntdIcon as Icon } from '../../antdIcon';
import { feedback, FEEDBACK_MESSAGES } from '../../feedback';
import { getPopupContainer } from '../../popupLayer';
import { CardLabel } from '../type';
import { getLabelSuggestions } from './labelSuggestion';
import { LABEL_COLORS, normalizeLabelColors } from './labelPalette';
import { useLabelStyle } from './labelPaletteContext';
import { useI18n } from '../../../i18n';
import { Hint } from '../../../../components/common/Hint/Hint';
import { pressable } from '../../../../components/common/pressable';

const LabelRow = styled.div`
    display: flex;
    align-items: center;
    margin-bottom: 6px;
`;

/**
 * The label list is a wrapping chip cloud (the same layout the suggestion
 * dropdown below and the card face already use), not one row per label: N
 * labels on N rows used to stretch the card editor dialog by N * rowHeight.
 *
 * Deliberately NO max-height cap: the cloud is expected to stay short, and a
 * cap would only hide labels behind an inner scrollbar.
 */
const LabelCloud = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    margin-bottom: 6px;
`;

/**
 * A chip is one clickable pill: the name opens the edit popover, the embedded
 * cross removes it (no separate edit/delete icons anymore). `max-width` +
 * ellipsis keep long names from blowing up a cloud row; the cross lives in
 * its own flex child so it stays visible regardless of the name length.
 *
 * Size follows the card face's `.card-label` (0.85em / 1.5 / 1px 0.6em /
 * max-width 110px): the three pill locations must read as the same component,
 * so none of them defines its own metrics.
 *
 * Colours are inline (`style` from labelPalette): the fill is the label colour
 * tinted onto the editor surface and the text is the same hue
 * darkened/lightened to 4.5:1. There is no outline — a 1px same-hue edge on
 * the rounded pill antialiased badly against both surfaces.
 */
const LabelChip = styled.span`
    display: inline-flex;
    align-items: stretch;
    border-radius: 1em;
    font-size: 0.85em;
    line-height: 1.5;
    box-sizing: border-box;
    white-space: nowrap;
    max-width: 110px;
    overflow: hidden;
    cursor: pointer;
    user-select: none;
`;

/**
 * Hover feedback differs per zone on purpose (edit vs delete must read as two
 * different affordances): hovering the name brightens the whole pill, hovering
 * the cross paints a local dark segment with the cross at full opacity.
 *
 * The name brightens *down* (0.94, not 1.15): the pill is a light tint with
 * dark same-hue text, so brightening it would walk the text back below the
 * 4.5:1 the palette just computed. The same applies to the cross segment below,
 * whose old 0.3 black wash read as a heavy grey block on the light tint.
 *
 * The name's left padding (0.6em) and the cross's right padding (0.6em) match
 * the card face's horizontal padding, so the text starts and the pill ends at
 * the same inset. The name's right padding stays tight (0.35em): together with
 * the cross's own 0.15em left padding it leaves only ~6px between text and
 * cross -- the old 0.7em/0.5em pair read as a gap that was far too wide.
 */
const ChipName = styled.span`
    min-width: 0;
    padding: 1px 0.35em 1px 0.6em;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: filter 0.15s ease;

    &:hover {
        filter: brightness(0.94);
    }
`;

/**
 * The cross is a plain `×` text glyph, not an antd `Icon`: `.anticon` ships
 * `line-height: 0` + `vertical-align: -0.125em`, which collapses its box in a
 * flex container and leaves the glyph off the text baseline. As text it
 * inherits the pill's font-size and line-height, so its line box is identical
 * to the name's and the two sit exactly level.
 */
const ChipRemove = styled.span`
    flex: none;
    display: inline-flex;
    align-items: center;
    padding: 1px 0.6em 1px 0.15em;
    opacity: 0.75;
    transition:
        background-color 0.15s ease,
        opacity 0.15s ease;

    &:hover {
        background-color: rgba(0, 0, 0, 0.12);
        opacity: 1;
    }
`;

const ColorDot = styled.span<{ $color: string; $selected: boolean }>`
    display: inline-block;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background-color: ${(props) => props.$color};
    cursor: pointer;
    margin-right: 4px;
    /* Selection ring follows the theme: the old hard-coded #333 was invisible
       on the dark theme (#1f1f1f) popover surface. The --pl-text token keeps
       the old dark look in the light theme (rgba(0,0,0,0.85)) and turns it
       into a light ring on a dark surface (rgba(255,255,255,0.85)). */
    border: ${(props) => (props.$selected ? '2px solid var(--pl-text)' : '2px solid transparent')};
    box-sizing: border-box;
`;

/**
 * An empty slot: a dashed ring with a plus. It is not a colour, so it never
 * takes the selected state; clicking it opens the picker straight away.
 */
const EmptyDot = styled.span`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    box-sizing: border-box;
    margin-right: 4px;
    border: 1px dashed var(--pl-text-tertiary);
    border-radius: 50%;
    color: var(--pl-text-tertiary);
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    user-select: none;

    &:hover {
        border-color: var(--pl-text);
        color: var(--pl-text);
    }
`;

const ColorGroup = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 4px;
    /* Let the row shrink and wrap the fifteen dots instead of pushing the
       name field and the Add button out of the modal. */
    min-width: 0;
    margin-left: 8px;
    padding-left: 8px;
    border-left: 1px solid rgba(0, 0, 0, 0.1);
`;

const ColorGroupLabel = styled.span`
    user-select: none;
    color: var(--pl-text-secondary);
    font-size: 0.8rem;
    margin-right: 4px;
`;

/**
 * Positioning anchor for the slot editor. `Hint` is a plain function component
 * (it does not forward refs), so it cannot be the child of an antd `Popover`;
 * this span is the trigger instead, and the dot keeps its own hover hint
 * inside it.
 */
const DotAnchor = styled.span`
    display: inline-flex;
    align-items: center;
`;

/** Reset row under the picker, inside the same surface as the colour controls. */
const SlotActions = styled.div`
    display: flex;
    justify-content: flex-end;
    margin-top: 8px;
`;

/** Layout box of the edit popover: name field + palette + save. */
const EditPanelBox = styled.div`
    width: 260px;
`;

/**
 * The popover body: name field + palette + save. It focuses its name field
 * from a MOUNT effect -- that runs in the popup's own commit, after every ref
 * in that tree is attached -- unlike the Input's `autoFocus` prop, which fires
 * during the child's commitMount, before rc-select's root ref exists, and
 * makes rc-select's unguarded `classes(rootRef)` throw "A DOM element
 * reference is required" on every open.
 *
 * The element is keyed by the edit session (see `editSession` in LabelEditor):
 * rc-trigger caches the popup after the first open, so the key is what makes
 * every open remount -- and therefore refocus -- the panel.
 */
const EditPanel: FC<{
    onKeyDown: (event: React.KeyboardEvent) => void;
    children: React.ReactNode;
}> = ({ onKeyDown, children }) => {
    const panelRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        const input = panelRef.current ? panelRef.current.querySelector('input') : null;
        if (input) {
            input.focus();
        }
    }, []);
    return (
        <EditPanelBox ref={panelRef} onKeyDown={onKeyDown}>
            {children}
        </EditPanelBox>
    );
};

const EditColorRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin-top: 8px;
`;

const EditActions = styled.div`
    display: flex;
    justify-content: flex-end;
    margin-top: 10px;
`;

type ColorRow = 'new' | 'edit';

/**
 * Which slot currently holds `color`. Slot identity is the position in the
 * palette, so two slots may share a colour and the first match wins; a label
 * whose colour is not in the palette (an older card, or a suggestion that kept
 * its own hex) has no slot at all and therefore no highlighted dot.
 */
const slotForColor = (colors: Array<string | null>, color: string): number | null => {
    const normalized = color.trim().toLowerCase();
    const index = colors.findIndex((candidate) => candidate !== null && candidate === normalized);
    return index === -1 ? null : index;
};

/**
 * Wrapper around antd's ColorPicker panel: it gives the slot an accessible
 * name and puts the reset action on the same surface as the picker, so one
 * click on a selected dot is all it takes to change or reset that slot.
 *
 * Esc must not bubble to the label popover's own handler, which would close
 * the whole editor; the focus is handed back to the dot after closing.
 */
const SlotPanel: FC<{
    label: string;
    resetLabel: string;
    onReset: () => void;
    onClose: () => void;
    children: React.ReactNode;
}> = ({ label, resetLabel, onReset, onClose, children }) => {
    const ref = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        // The picker's first input is the hex field; focusing it puts a
        // keyboard user straight on the value they came here to change.
        ref.current?.querySelector('input')?.focus();
    }, []);

    return (
        <div
            ref={ref}
            role="group"
            aria-label={label}
            onKeyDown={(event) => {
                if (event.key === 'Escape' || event.keyCode === 27) {
                    event.stopPropagation();
                    onClose();
                }
            }}
        >
            {children}
            <SlotActions>
                <Button size="small" onClick={onReset}>
                    {resetLabel}
                </Button>
            </SlotActions>
        </div>
    );
};

interface ColorDotsProps {
    colors: Array<string | null>;
    row: ColorRow;
    selectedSlot: number | null;
    editingSlot: { row: ColorRow; index: number } | null;
    onActivate: (row: ColorRow, index: number) => void;
    onSlotColorChange: (row: ColorRow, index: number, color: string) => void;
    onSlotReset: (row: ColorRow, index: number) => void;
    onSlotClose: (row: ColorRow, index: number) => void;
    popupContainer: (triggerNode?: HTMLElement) => HTMLElement;
}

/**
 * One row of palette dots. The first click selects the slot's colour; clicking
 * the already-selected dot opens its colour panel. `select` and `edit` are
 * therefore the same handler: what changes is the dot's position in the state
 * machine, not the event.
 *
 * The selected state is the slot index, not the colour value: two slots may
 * hold the same colour, and comparing values would light both of them.
 * `key` is the index for the same reason (two equal colours cannot share a
 * React key).
 */
const ColorDots: FC<ColorDotsProps> = ({
    colors,
    row,
    selectedSlot,
    editingSlot,
    onActivate,
    onSlotColorChange,
    onSlotReset,
    onSlotClose,
    popupContainer,
}) => {
    const { t } = useI18n();
    const dotRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
    // Index of the dot a click just selected. Entering the selected state adds
    // the Hint wrapper, which remounts the dot; the effect below hands the
    // focus to the new node so the second Enter/Space still lands on it.
    const focusSlotRef = React.useRef<number | null>(null);
    // Index of the dot a just-closed panel should return the focus to. A
    // filled extra slot and an empty one are different DOM nodes, so the node
    // that opened the panel may be gone by the time it closes.
    const pendingFocusRef = React.useRef<number | null>(null);

    React.useEffect(() => {
        if (focusSlotRef.current === null) {
            return;
        }
        const target = dotRefs.current[focusSlotRef.current];
        focusSlotRef.current = null;
        target?.focus();
    }, [selectedSlot]);

    React.useEffect(() => {
        if (editingSlot !== null) {
            return;
        }
        const index = pendingFocusRef.current;
        if (index === null) {
            return;
        }
        pendingFocusRef.current = null;
        dotRefs.current[index]?.focus();
    }, [editingSlot]);

    return (
        <>
            {colors.map((color, index) => {
                const empty = color === null;
                const selected = !empty && selectedSlot === index;
                const open = editingSlot?.row === row && editingSlot.index === index;
                const dot = empty ? (
                    <EmptyDot
                        ref={(element) => {
                            dotRefs.current[index] = element;
                        }}
                        aria-label={t('kanban.labelEditor.addColor', index + 1)}
                        {...pressable()}
                        onClick={(event) => {
                            event.stopPropagation();
                            onActivate(row, index);
                        }}
                    >
                        +
                    </EmptyDot>
                ) : (
                    <ColorDot
                        ref={(element) => {
                            dotRefs.current[index] = element;
                        }}
                        $color={color}
                        $selected={selected}
                        aria-pressed={selected}
                        aria-label={
                            selected
                                ? t('kanban.labelEditor.editColor', color)
                                : t('kanban.labelEditor.selectColor', color)
                        }
                        {...pressable()}
                        onClick={(event) => {
                            if (!selected) {
                                focusSlotRef.current = index;
                            }
                            // The picker's own click trigger would toggle its
                            // internal visibility after this handler ran and
                            // close the panel the second click just opened.
                            // Opening is entirely state-driven; outside clicks
                            // still close through the popup.
                            event.stopPropagation();
                            onActivate(row, index);
                        }}
                    />
                );

                return (
                    <ColorPicker
                        key={index}
                        value={color ?? LABEL_COLORS[0]}
                        open={open}
                        trigger="click"
                        format="hex"
                        // Only opaque six-digit hex reaches the palette:
                        // `labelPalette` cannot parse `rgba()` and would fall
                        // back to a colourless pill.
                        disabledAlpha
                        disabledFormat
                        destroyOnHidden
                        placement="bottom"
                        // Only the close half is ours: opening is decided by
                        // `onActivate`, so a first click on an unselected dot
                        // selects a colour without also opening its panel.
                        onOpenChange={(next) => {
                            if (!next) {
                                onSlotClose(row, index);
                            }
                        }}
                        getPopupContainer={popupContainer}
                        onChangeComplete={(value) =>
                            onSlotColorChange(row, index, value.toHexString().toLowerCase())
                        }
                        panelRender={(panel) => (
                            <SlotPanel
                                label={t('kanban.labelEditor.colorSlot', index + 1)}
                                resetLabel={
                                    index < LABEL_COLORS.length
                                        ? t('kanban.labelEditor.restoreDefault')
                                        : t('kanban.labelEditor.clearColor')
                                }
                                onReset={() => {
                                    onSlotReset(row, index);
                                    // An extra slot has no factory colour to go
                                    // back to; clearing it leaves nothing to
                                    // edit, so close the panel and return the
                                    // focus to the now-empty slot.
                                    if (index >= LABEL_COLORS.length) {
                                        pendingFocusRef.current = index;
                                        onSlotClose(row, index);
                                    }
                                }}
                                onClose={() => {
                                    pendingFocusRef.current = index;
                                    onSlotClose(row, index);
                                }}
                            >
                                {panel}
                            </SlotPanel>
                        )}
                    >
                        <DotAnchor>
                            {selected ? (
                                <Hint label={t('kanban.labelEditor.editColorHint')}>{dot}</Hint>
                            ) : (
                                dot
                            )}
                        </DotAnchor>
                    </ColorPicker>
                );
            })}
        </>
    );
};

const SuggestionChip = styled.span`
    display: inline-block;
    border-radius: 1em;
    padding: 1px 0.6em;
    font-size: 0.85em;
    /* Explicit, not inherited from antd's option row (1.6): same metric as
       the card face pill. */
    line-height: 1.5;
    box-sizing: border-box;
    margin-right: 0;
    white-space: nowrap;
    max-width: 110px;
    overflow: hidden;
    text-overflow: ellipsis;
`;

/**
 * The suggestion dropdown is portaled outside this component's subtree, so a
 * scoped styled-component cannot reach it -- restyle it through
 * `classNames.popup.root` with these global rules instead.
 *
 * Layout goal: the same wrapping chip cloud the search panel uses
 * (SearchPanel's Group), instead of antd's vertical list. Ant Design injects
 * component styles at runtime, so the rules that fight its `:not(.…-disabled)`
 * hover/active selectors carry the `html` prefix to stay specific enough.
 *
 * The scrolling holder and its flex container are addressed by antd's own
 * class names, which the v6 migration renamed: the option list moved from
 * `rc-virtual-list` to `@rc-component/virtual-list`, and antd now prefixes it
 * with the select's `-dropdown-list` (`Select.style` styles
 * `${componentCls}-dropdown-list-scrollbar`). The old `rc-virtual-list-*`
 * selectors matched nothing under v6, so `-holder-inner` kept rc-virtual-list's
 * inline `flex-direction: column` and the chips collapsed back into one
 * option per row. Keep these in sync with `@rc-component/virtual-list`
 * (List/Filler) when antd changes its list prefix again.
 */
const LabelSuggestDropdownStyle = createGlobalStyle`
    html .pl-label-suggest-dropdown .ant-select-dropdown-list-holder {
        max-height: 240px;
        overflow-y: auto;
    }

    html .pl-label-suggest-dropdown .ant-select-dropdown-list-holder-inner {
        display: flex;
        flex-direction: row !important;
        flex-wrap: wrap !important;
        align-items: flex-start;
        align-content: flex-start;
        gap: 4px 8px;
        padding: 4px;
        box-sizing: border-box;
    }

    html .pl-label-suggest-dropdown .ant-select-item-option {
        display: inline-flex;
        align-items: center;
        min-height: 0;
        padding: 0;
        overflow: visible;
        height: auto;
        line-height: 1.6;
        background-color: transparent;
    }

    html .pl-label-suggest-dropdown .ant-select-item-option-content {
        display: flex;
        align-items: center;
        flex: none;
        overflow: visible;
    }

    /* antd's hover/active/selected highlights would paint blue/grey blocks
       behind the chips; keep the list background clean and mark the focused
       item on the chip itself instead. */
    html .pl-label-suggest-dropdown
        .ant-select-item-option:hover:not(.ant-select-item-option-disabled),
    html .pl-label-suggest-dropdown
        .ant-select-item-option-active:not(.ant-select-item-option-disabled),
    html .pl-label-suggest-dropdown .ant-select-item-option-selected {
        background-color: transparent;
    }

    html .pl-label-suggest-dropdown
        .ant-select-item-option-active:not(.ant-select-item-option-disabled)
        .pl-suggest-chip {
        /* No offset: the ring must hug the pill. The pill has no border of its
           own any more, so a 1px gap here reads as a stray halo around the
           chip the pointer is on. */
        outline: 2px solid var(--pl-text);
        outline-offset: 0;
    }

    html .pl-label-suggest-dropdown
        .ant-select-item-option:hover:not(.ant-select-item-option-disabled)
        .pl-suggest-chip {
        /* Darken like the editor chip, not brighten: the pill is a light tint
           with dark text and brightening would undo the 4.5:1 text contrast. */
        filter: brightness(0.94);
    }
`;

/**
 * Container for popups opened from inside the edit popover.
 *
 * The AutoComplete dropdown and the colour-slot panel normally portal into the
 * shared popup layer (popupLayer.ts) so they fade with the page. Inside the
 * edit popover that would put them OUTSIDE the popover's popup node, and
 * rc-trigger closes a click-triggered popover on any mousedown outside it --
 * pressing a suggestion or the colour input would collapse the popover before
 * the interaction landed. Mount them inside the popover element instead; the
 * popover itself already lives in the popup layer, so they stay in the opacity
 * layer too.
 *
 * `node` is whatever the trigger library hands to getPopupContainer (a DOM node
 * in practice; the antd typing says React.ReactNode). The activeElement
 * fallback covers a non-DOM argument: the popover input is focused while its
 * dropdown opens.
 */
const getNestedPopupContainer = (node: any): HTMLElement => {
    const fromNode: Element | null =
        node && typeof node.closest === 'function' ? (node as Element) : null;
    const active = document.activeElement;
    const fromActive: Element | null =
        active && typeof active.closest === 'function' ? active : null;
    const start = fromNode || fromActive;
    const popover = start ? start.closest('.ant-popover') : null;
    return popover ? (popover as HTMLElement) : getPopupContainer();
};

/**
 * Is a suggestion chip currently highlighted in the visible dropdown?
 *
 * Enter reaches antd Input's `onPressEnter` BEFORE rc-select's own keydown
 * handler (antd input/Input.js calls onPressEnter first, then the merged
 * onKeyDown). While a suggestion is highlighted, that keypress belongs to the
 * dropdown: rc-select selects the chip right after this handler and fires
 * `onSelect`, which commits the label directly. Committing from `onPressEnter`
 * as well would add the half-typed text AND the picked suggestion -- two
 * commits for one keypress.
 *
 * The DOM check mirrors the one in CardEditor's document listener: a closed
 * rc-select dropdown stays mounted (with `ant-select-dropdown-hidden` on its
 * wrap, where the popup root class lives) and its active-item class survives
 * closing, so the wrap must be visible for the highlight to count. Only the
 * focused input's dropdown is ever un-hidden at a time, so a single selector
 * covers both the add row and the edit popover. `defaultActiveFirstOption`
 * (rc-select default) keeps the first option active whenever options exist;
 * with no options (a brand-new name) nothing is active and a bare Enter
 * commits the typed text as before.
 */
const hasHighlightedSuggestion = (): boolean =>
    !!document.querySelector(
        '.pl-label-suggest-dropdown:not(.ant-select-dropdown-hidden)' +
            ' .ant-select-item-option-active'
    );

interface Props {
    labels: CardLabel[];
    onChange: (labels: CardLabel[]) => void;
    suggestions?: { name: string; color: string }[];
    /** The editable ten-slot palette; defaults to the factory colours. */
    palette?: Array<string | null>;
    onPaletteChange?: (colors: Array<string | null>) => void;
}

export const LabelEditor: FC<Props> = ({
    labels,
    onChange,
    suggestions,
    palette,
    onPaletteChange,
}) => {
    const { t } = useI18n();
    const styleForLabel = useLabelStyle();
    // Normalizing here as well as in the settings action keeps a hand-edited
    // or short stored palette from producing undefined dots in the editor.
    const colors = React.useMemo(() => normalizeLabelColors(palette), [palette]);
    const [newName, setNewName] = useState('');
    const [newColor, setNewColor] = useState(colors[0] ?? LABEL_COLORS[0]);
    const [newSlot, setNewSlot] = useState<number | null>(0);
    const [editingIndex, setEditingIndex] = useState<number | undefined>(undefined);
    // Monotonic open counter: keys the edit panel so every open remounts it
    // (rc-trigger caches the popup subtree after the first open).
    const [editSession, setEditSession] = useState(0);
    const [editName, setEditName] = useState('');
    const [editColor, setEditColor] = useState(colors[0] ?? LABEL_COLORS[0]);
    const [editSlot, setEditSlot] = useState<number | null>(0);
    // Which palette slot's colour panel is open. Only one can be open at a
    // time, across both rows.
    const [editingSlot, setEditingSlot] = useState<{ row: ColorRow; index: number } | null>(null);
    // Explicit palette clicks should win over the auto-matched suggestion color.
    // One flag per row: the "new label" row and the "edit label" row otherwise
    // suppress each other's auto-color sync (WYSIWYG bug).
    const [colorTouched, setColorTouched] = useState(false);
    const [editColorTouched, setEditColorTouched] = useState(false);
    const nameColorMap = new Map<string, string>();
    for (const suggestion of suggestions ?? []) {
        nameColorMap.set(suggestion.name, suggestion.color);
    }

    // Picking a suggestion (click, or Enter on the highlighted chip) commits
    // it right away with its board color. Filling the input first made every
    // pick a two-step action; the typed-name path (no matching suggestion)
    // still goes through the Add button / a plain Enter.
    const onNewNameSelect = (value: any) => {
        const name = String(value).trim();
        const matchedColor = nameColorMap.get(name);
        if (matchedColor) {
            addLabel(name, matchedColor);
        } else {
            // Defensive: every suggestion comes from nameColorMap, so this
            // branch should be unreachable -- fall back to the old fill.
            setNewName(name);
        }
    };

    // A slot's colour can change while it is selected (the user edits that
    // slot, or a reset fills it back in). Keep the pending colour in step,
    // otherwise Add/OK would write the previous hex.
    //
    // Deliberately does NOT set `colorTouched`: a palette loaded at startup or
    // reset globally must not look like an explicit pick, or the suggestion
    // auto-colour below would stop working.
    React.useEffect(() => {
        if (newSlot === null) {
            return;
        }
        const next = colors[newSlot];
        if (next === null) {
            // The selected extra slot was cleared; there is no colour left to
            // carry over as the pending choice.
            setNewSlot(null);
            return;
        }
        if (next !== undefined && next !== newColor) {
            setNewColor(next);
        }
    }, [colors, newSlot, newColor]);

    React.useEffect(() => {
        if (editSlot === null) {
            return;
        }
        const next = colors[editSlot];
        if (next === null) {
            setEditSlot(null);
            return;
        }
        if (next !== undefined && next !== editColor) {
            setEditColor(next);
        }
    }, [colors, editSlot, editColor]);

    /** First click selects the slot; clicking the selected dot opens its panel. */
    const activateDot = (row: ColorRow, index: number) => {
        const color = colors[index];

        // An empty slot has no colour to select: the click belongs to the
        // picker, so open it directly.
        if (color === null) {
            setEditingSlot({ row, index });
            return;
        }

        if (editingSlot?.row === row && editingSlot.index === index) {
            setEditingSlot(null);
            return;
        }

        const selectedSlot = row === 'new' ? newSlot : editSlot;
        if (selectedSlot !== index) {
            if (row === 'new') {
                setNewSlot(index);
                setNewColor(color);
                setColorTouched(true);
            } else {
                setEditSlot(index);
                setEditColor(color);
                setEditColorTouched(true);
            }
            setEditingSlot(null);
            return;
        }

        setEditingSlot({ row, index });
    };

    const setSlotColor = (_row: ColorRow, index: number, color: string) => {
        if (!onPaletteChange) {
            return;
        }
        const next = colors.slice();
        next[index] = color;
        onPaletteChange(next);
    };

    const resetSlot = (_row: ColorRow, index: number) => {
        if (!onPaletteChange) {
            return;
        }
        const next = colors.slice();
        // Default slots go back to their factory colour; the extra five have
        // no factory colour and go back to empty.
        next[index] = index < LABEL_COLORS.length ? LABEL_COLORS[index] : null;
        onPaletteChange(next);
    };

    const closeSlot = (row: ColorRow, index: number) => {
        setEditingSlot((current) =>
            current && current.row === row && current.index === index ? null : current
        );
    };

    // Keep the palette highlight in sync with the color that will actually be
    // adopted, so the shown color always matches the applied one (WYSIWYG).
    React.useEffect(() => {
        if (colorTouched) {
            return;
        }
        const matchedColor = nameColorMap.get(newName.trim());
        if (matchedColor && matchedColor !== newColor) {
            setNewColor(matchedColor);
            setNewSlot(slotForColor(colors, matchedColor));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [newName, suggestions]);

    /**
     * `nameOverride`/`colorOverride` are how a suggestion pick commits: both
     * rows call this from `onSelect` with the picked name and board color.
     * Callers that pass no arguments (Add button, plain Enter) read the
     * current input/palette state instead.
     */
    const addLabel = (nameOverride?: string, colorOverride?: string) => {
        const name = (nameOverride !== undefined ? nameOverride : newName).trim();
        if (!name) {
            return;
        }

        if (labels.some((label) => label.name === name)) {
            feedback.toast({ kind: 'warning', content: FEEDBACK_MESSAGES.kanban.labelExists });
            return;
        }

        const color = colorOverride !== undefined ? colorOverride : newColor;
        onChange([...labels, { name, color }]);
        setNewName('');
        setNewColor(colors[0] ?? LABEL_COLORS[0]);
        setNewSlot(0);
        setColorTouched(false);
    };

    // Plain Enter in the add row. While a suggestion is highlighted this
    // steps aside -- rc-select's keydown (which runs right after antd's
    // onPressEnter) selects the chip and onSelect adds it directly. See
    // hasHighlightedSuggestion.
    const onNewNamePressEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
        // Ctrl+Enter is the card editor's save (document-level listener);
        // Alt/Shift combos belong to the OS/browser. Only a bare Enter
        // commits here.
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
            return;
        }

        if (hasHighlightedSuggestion()) {
            return;
        }

        const firstSuggestion = getLabelSuggestions(suggestions ?? [], labels, newName)[0];
        if (firstSuggestion) {
            addLabel(firstSuggestion.name, firstSuggestion.color);
        } else {
            addLabel();
        }
    };

    // Closing the edit popover. Also clears the "user picked a color" flag so
    // the next edit session starts from the WYSIWYG auto-color sync again
    // (previously only saveEdit could close the editor, so it alone reset it).
    const cancelEdit = () => {
        setEditingIndex(undefined);
        setEditColorTouched(false);
        // A colour panel belongs to this popover; leaving it open would make
        // it reappear over the next label this popover edits.
        setEditingSlot(null);
    };

    const removeLabel = (index: number) => {
        // A removal shifts every later index: leaving an open edit popover in
        // place would make it edit a different label (or nothing at all).
        cancelEdit();
        onChange(labels.filter((_, i) => i !== index));
    };

    const startEdit = (index: number) => {
        setEditingIndex(index);
        setEditName(labels[index].name);
        setEditColor(labels[index].color);
        setEditSlot(slotForColor(colors, labels[index].color));
        setEditColorTouched(false);
        setEditingSlot(null);
        // Bump the session so the panel remounts (rc-trigger caches the popup
        // after the first open) and takes focus again -- see EditPanel.
        setEditSession((session) => session + 1);
    };

    // Picking a suggestion in the edit popover renames/saves immediately
    // with the suggestion's board color -- the same "pick = commit"
    // semantics as the add row above.
    const onEditNameSelect = (value: any) => {
        const name = String(value).trim();
        const matchedColor = nameColorMap.get(name);
        if (matchedColor) {
            saveEdit(name, matchedColor);
        } else {
            // Defensive fallback, same as the add row.
            setEditName(name);
        }
    };

    // Same WYSIWYG sync for the edit row palette highlight.
    React.useEffect(() => {
        if (editColorTouched || editingIndex === undefined) {
            return;
        }
        const matchedColor = nameColorMap.get(editName.trim());
        if (matchedColor && matchedColor !== editColor) {
            setEditColor(matchedColor);
            setEditSlot(slotForColor(colors, matchedColor));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editName, editingIndex, suggestions]);

    /** Overrides: see addLabel -- a suggestion pick commits name + color. */
    const saveEdit = (nameOverride?: string, colorOverride?: string) => {
        if (editingIndex === undefined) {
            return;
        }

        const name = (nameOverride !== undefined ? nameOverride : editName).trim();
        if (!name) {
            return;
        }

        if (labels.some((label, i) => i !== editingIndex && label.name === name)) {
            feedback.toast({ kind: 'warning', content: FEEDBACK_MESSAGES.kanban.labelExists });
            return;
        }

        const color = colorOverride !== undefined ? colorOverride : editColor;
        const next = labels.slice();
        next[editingIndex] = { name, color };
        onChange(next);
        cancelEdit();
    };

    // Plain Enter in the edit popover: identical to the add row -- a
    // highlighted suggestion belongs to rc-select, everything else saves the
    // typed name. (No modifier guard here: the card editor's document
    // listener deliberately ignores keys inside .ant-popover, so there is no
    // competing Ctrl+Enter meaning in this popup.)
    const onEditNamePressEnter = () => {
        if (hasHighlightedSuggestion()) {
            return;
        }

        saveEdit();
    };

    // All board labels not yet on this card, filtered by the typed text and
    // ordered alphabetically (see labelSuggestion.ts). No 8-item cap: an empty
    // input lists the whole board palette, rendered as a wrapping chip cloud
    // (LabelSuggestDropdownStyle) like the search panel's #TAGS group.
    // antd v5: `options` with plain string values, so the input always holds
    // the label name (never "[object Object]"). The chip rendering moves to
    // `label` nodes; `optionLabelProp` no longer exists.
    const suggestionOptions = (input: string, excludeLabels: CardLabel[]) =>
        getLabelSuggestions(suggestions ?? [], excludeLabels, input).map(({ name, color }) => ({
            value: name,
            label: (
                <SuggestionChip className="pl-suggest-chip" style={styleForLabel(color)}>
                    {name}
                </SuggestionChip>
            ),
        }));

    // Esc cancels just the label edit. The card editor's document-level
    // Ctrl+Enter/Esc listener deliberately ignores keys originating inside
    // `.ant-popover` (it must not close the whole dialog from a nested
    // popup), so the popover owns its own Escape.
    const onEditPanelKeyDown = (event: React.KeyboardEvent) => {
        if (event.key === 'Escape' || event.keyCode === 27) {
            cancelEdit();
        }
    };

    return (
        <div>
            <LabelSuggestDropdownStyle />
            <LabelCloud>
                {labels.map((label, index) => (
                    <Popover
                        key={index}
                        // Controlled: the popover is open exactly while this
                        // chip is being edited. rc-trigger only reports the
                        // transitions here -- opening = startEdit, any close
                        // (toggle, click outside, save) = cancelEdit.
                        open={editingIndex === index}
                        trigger="click"
                        placement="bottom"
                        onOpenChange={(open) => (open ? startEdit(index) : cancelEdit())}
                        getPopupContainer={getPopupContainer}
                        content={
                            <EditPanel key={editSession} onKeyDown={onEditPanelKeyDown}>
                                <AutoComplete
                                    style={{ width: '100%' }}
                                    value={editName}
                                    listHeight={240}
                                    virtual={false}
                                    options={suggestionOptions(
                                        editName,
                                        labels.filter((_, i) => i !== editingIndex)
                                    )}
                                    classNames={{
                                        popup: { root: 'pl-label-suggest-dropdown' },
                                    }}
                                    notFoundContent="No matching labels"
                                    // NOT the bare popup layer here: see
                                    // getNestedPopupContainer -- inside the
                                    // popover the dropdown must live in the
                                    // popover node or a suggestion press
                                    // closes the popover before its click.
                                    getPopupContainer={getNestedPopupContainer}
                                    onSelect={onEditNameSelect}
                                    onChange={(value: any) => setEditName(value)}
                                    showSearch={{ filterOption: false }}
                                >
                                    <Input
                                        aria-label={t('kanban.labelEditor.namePlaceholder')}
                                        onPressEnter={onEditNamePressEnter}
                                    />
                                </AutoComplete>
                                <EditColorRow>
                                    <ColorGroupLabel>
                                        {t('kanban.labelEditor.color')}
                                    </ColorGroupLabel>
                                    <ColorDots
                                        colors={colors}
                                        row="edit"
                                        selectedSlot={editSlot}
                                        editingSlot={editingSlot}
                                        onActivate={activateDot}
                                        onSlotColorChange={setSlotColor}
                                        onSlotReset={resetSlot}
                                        onSlotClose={closeSlot}
                                        popupContainer={getNestedPopupContainer}
                                    />
                                </EditColorRow>
                                <EditActions>
                                    <Button size="small" type="primary" onClick={() => saveEdit()}>
                                        OK
                                    </Button>
                                </EditActions>
                            </EditPanel>
                        }
                    >
                        <LabelChip style={styleForLabel(label.color)}>
                            <Hint kind="live" label={label.name}>
                                <ChipName>{label.name}</ChipName>
                            </Hint>
                            <Hint label={t('kanban.labelEditor.remove')}>
                                <ChipRemove
                                    aria-label={t('kanban.labelEditor.remove')}
                                    {...pressable()}
                                    onClick={(event) => {
                                        // Keep the press from reaching the Popover
                                        // trigger: it would reopen the editor this
                                        // removal is about to close.
                                        event.stopPropagation();
                                        removeLabel(index);
                                    }}
                                >
                                    &times;
                                </ChipRemove>
                            </Hint>
                        </LabelChip>
                    </Popover>
                ))}
            </LabelCloud>
            <LabelRow>
                <AutoComplete
                    style={{ width: 280 }}
                    value={newName}
                    listHeight={240}
                    virtual={false}
                    options={suggestionOptions(newName, labels)}
                    classNames={{
                        popup: { root: 'pl-label-suggest-dropdown' },
                    }}
                    notFoundContent="No matching labels"
                    // Portals into the opacity layer (popupLayer.ts).
                    getPopupContainer={getPopupContainer}
                    onSelect={onNewNameSelect}
                    onChange={(value: any) => setNewName(value)}
                    showSearch={{ filterOption: false }}
                >
                    <Input
                        placeholder={t('kanban.labelEditor.namePlaceholder')}
                        aria-label={t('kanban.labelEditor.namePlaceholder')}
                        onPressEnter={onNewNamePressEnter}
                    />
                </AutoComplete>
                <Button
                    size="small"
                    type="primary"
                    icon={<Icon type="plus" />}
                    style={{ marginLeft: 8 }}
                    disabled={
                        !newName.trim() || labels.some((label) => label.name === newName.trim())
                    }
                    onClick={() => addLabel()}
                >
                    Add
                </Button>
                <ColorGroup>
                    <ColorGroupLabel>{t('kanban.labelEditor.color')}</ColorGroupLabel>
                    <ColorDots
                        colors={colors}
                        row="new"
                        selectedSlot={newSlot}
                        editingSlot={editingSlot}
                        onActivate={activateDot}
                        onSlotColorChange={setSlotColor}
                        onSlotReset={resetSlot}
                        onSlotClose={closeSlot}
                        popupContainer={getPopupContainer}
                    />
                </ColorGroup>
            </LabelRow>
        </div>
    );
};

export default LabelEditor;
