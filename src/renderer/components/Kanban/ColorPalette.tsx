import React, { FC } from 'react';
import styled from 'styled-components';
import { Button, ColorPicker } from 'antd';
import { getPopupContainer } from '../popupLayer';
import { useI18n } from '../../i18n';
import { Hint } from '../../../components/common/Hint/Hint';
import { pressable } from '../../../components/common/pressable';
import { LABEL_COLORS } from './Card/labelPalette';

/**
 * Shared colour-slot dots for the label palette and the board colour palette.
 *
 * Slot identity is the position in the palette, so two slots may share a
 * colour and the first match wins. A colour that is not in the palette has no
 * slot and therefore no highlighted dot.
 */
export const slotForColor = (colors: Array<string | null>, color: string): number | null => {
    const normalized = color.trim().toLowerCase();
    const index = colors.findIndex((candidate) => candidate !== null && candidate === normalized);
    return index === -1 ? null : index;
};

export interface PaletteSlotsOptions {
    colors: Array<string | null>;
    selectedSlot: number | null;
    editingSlot: number | null;
    onSelectedSlotChange: (slot: number | null) => void;
    onEditingSlotChange: (slot: number | null) => void;
    onColorChange: (color: string) => void;
    onPaletteChange?: (colors: Array<string | null>) => void;
}

/**
 * The slot state machine shared by the label palette and the board colour
 * palette:
 *
 * - clicking an unselected filled slot selects its colour;
 * - clicking the selected slot opens its colour panel;
 * - clicking an empty slot opens its colour panel straight away;
 * - filling an empty slot auto-selects the new colour (when the palette has a
 *   caller that can store it);
 * - a factory slot resets to its factory colour, an extra slot clears to
 *   empty; clearing a selected extra slot keeps the pending colour value but
 *   drops the selection.
 */
export function usePaletteSlots({
    colors,
    selectedSlot,
    editingSlot,
    onSelectedSlotChange,
    onEditingSlotChange,
    onColorChange,
    onPaletteChange,
}: PaletteSlotsOptions) {
    const activateSlot = (index: number) => {
        const slotColor = colors[index];
        if (slotColor === null) {
            onEditingSlotChange(index);
            return;
        }
        if (editingSlot === index) {
            onEditingSlotChange(null);
            return;
        }
        if (selectedSlot !== index) {
            onSelectedSlotChange(index);
            onEditingSlotChange(null);
            onColorChange(slotColor.toLowerCase());
            return;
        }
        onEditingSlotChange(index);
    };

    const setSlotColor = (index: number, color: string) => {
        if (!onPaletteChange) {
            return;
        }
        const wasEmpty = colors[index] === null;
        const next = colors.slice();
        next[index] = color;
        onPaletteChange(next);
        if (wasEmpty) {
            onSelectedSlotChange(index);
            onColorChange(color);
        } else if (selectedSlot === index) {
            onColorChange(color);
        }
    };

    const resetSlot = (index: number) => {
        if (!onPaletteChange) {
            return;
        }
        const factoryColor = index < LABEL_COLORS.length ? LABEL_COLORS[index].toLowerCase() : null;
        const next = colors.slice();
        next[index] = factoryColor;
        onPaletteChange(next);
        if (factoryColor !== null) {
            if (selectedSlot === index) {
                onColorChange(factoryColor);
            }
        } else if (selectedSlot === index) {
            onSelectedSlotChange(null);
        }
    };

    const closeSlot = (index: number) => {
        if (editingSlot === index) {
            onEditingSlotChange(null);
        }
    };

    return { activateSlot, setSlotColor, resetSlot, closeSlot };
}

/**
 * Container for popups opened from inside another popover (a palette panel
 * inside the label edit popover or the board mark popover). Mounting the
 * picker in the enclosing `.ant-popover` keeps a click in the picker from
 * counting as an outside click and closing that popover.
 */
export const getNestedPopupContainer = (node: any): HTMLElement => {
    const fromNode: Element | null =
        node && typeof node.closest === 'function' ? (node as Element) : null;
    const active = document.activeElement;
    const fromActive: Element | null =
        active && typeof active.closest === 'function' ? active : null;
    const start = fromNode || fromActive;
    const popover = start ? start.closest('.ant-popover') : null;
    return popover ? (popover as HTMLElement) : getPopupContainer();
};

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

/**
 * Wrapper around antd's ColorPicker panel: it gives the slot an accessible
 * name and puts the reset action on the same surface as the picker, so one
 * click on a selected dot is all it takes to change or reset that slot.
 *
 * Esc must not bubble to the outer popover's own handler, which would close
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
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- The group only catches Escape bubbling from child controls; it is not an interactive entry point.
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

export interface ColorDotsProps {
    colors: Array<string | null>;
    selectedSlot: number | null;
    /** Index of the slot whose colour panel is open, if any. */
    editingSlot: number | null;
    onActivate: (index: number) => void;
    onSlotColorChange: (index: number, color: string) => void;
    onSlotReset: (index: number) => void;
    onSlotClose: (index: number) => void;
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
export const ColorDots: FC<ColorDotsProps> = ({
    colors,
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
                const open = editingSlot === index;
                const dot = empty ? (
                    <EmptyDot
                        ref={(element) => {
                            dotRefs.current[index] = element;
                        }}
                        aria-label={t('kanban.labelEditor.addColor', index + 1)}
                        {...pressable()}
                        onClick={(event) => {
                            event.stopPropagation();
                            onActivate(index);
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
                            onActivate(index);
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
                                onSlotClose(index);
                            }
                        }}
                        getPopupContainer={popupContainer}
                        onChangeComplete={(value) =>
                            onSlotColorChange(index, value.toHexString().toLowerCase())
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
                                    onSlotReset(index);
                                    // An extra slot has no factory colour to go
                                    // back to; clearing it leaves nothing to
                                    // edit, so close the panel and return the
                                    // focus to the now-empty slot.
                                    if (index >= LABEL_COLORS.length) {
                                        pendingFocusRef.current = index;
                                        onSlotClose(index);
                                    }
                                }}
                                onClose={() => {
                                    pendingFocusRef.current = index;
                                    onSlotClose(index);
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
