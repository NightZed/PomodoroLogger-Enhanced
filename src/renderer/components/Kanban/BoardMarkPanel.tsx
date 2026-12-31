import * as React from 'react';
import styled from 'styled-components';
import { useI18n } from '../../i18n';
import { ColorDots, getNestedPopupContainer, slotForColor, usePaletteSlots } from './ColorPalette';
import type { BoardColorStyle } from './type';
import {
    BOARD_COLOR_STYLES,
    BOARD_ICON_OPTIONS,
    BOARD_ICON_SECTIONS,
    boardMarkSurfaceStyle,
    resolveBoardMarkVisual,
} from './boardMarks';
import type { BoardIconOption, BoardIconSection } from './boardMarks';

const Panel = styled.div`
    width: 300px;
    max-height: min(440px, calc(100vh - 180px));
    overflow-y: auto;
    box-sizing: border-box;
    padding: 2px;
`;

const SectionTitle = styled.div`
    font-size: 12px;
    font-weight: 600;
    color: var(--pl-text-secondary);
    margin: 10px 0 6px;

    &:first-child {
        margin-top: 0;
    }
`;

const IconGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
`;

const OptionButton = styled.button`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 34px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid transparent;
    background-color: transparent;
    color: var(--pl-text);
    font-size: 16px;
    cursor: pointer;

    &:hover {
        background-color: var(--pl-bg-hover);
    }

    &[aria-pressed='true'] {
        border-color: var(--pl-primary);
        background-color: var(--pl-bg-hover);
    }
`;

const NoIconButton = styled(OptionButton)`
    grid-column: 1 / -1;
    height: 28px;
    font-size: 12px;
`;

const ColorRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 4px;
`;

const DefaultColorButton = styled.button`
    height: 24px;
    padding: 0 8px;
    margin-right: 8px;
    border-radius: 12px;
    border: 1px solid var(--pl-border);
    background-color: transparent;
    color: var(--pl-text);
    font-size: 12px;
    cursor: pointer;

    &[aria-pressed='true'] {
        border-color: var(--pl-primary);
        background-color: var(--pl-bg-hover);
    }
`;

const StyleGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
`;

const StyleButton = styled.button`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 4px;
    border-radius: 6px;
    border: 1px solid var(--pl-border);
    background-color: transparent;
    color: var(--pl-text);
    font-size: 11px;
    line-height: 1.2;
    cursor: pointer;

    &[aria-pressed='true'] {
        border-color: var(--pl-primary);
        background-color: var(--pl-bg-hover);
    }
`;

const StylePreview = styled.span`
    display: block;
    width: 38px;
    height: 18px;
    border-radius: 3px;
    border: 1px solid var(--pl-border);
    box-sizing: border-box;
`;

export interface BoardMarkPanelProps {
    icon: string | undefined;
    onIconChange: (icon: string | undefined) => void;
    color: string | undefined;
    colorStyle: BoardColorStyle | undefined;
    /** Fifteen palette slots edited as a draft by the enclosing editor. */
    palette: Array<string | null>;
    onPaletteChange: (palette: Array<string | null>) => void;
    /** Colour shown in previews when no colour has been picked by hand. */
    effectiveColor: string;
    /** Surface the previews are painted on. */
    surface: string;
    onColorChange: (color: string | undefined) => void;
    onColorStyleChange: (style: BoardColorStyle | undefined) => void;
    onRequestClose: () => void;
}

/** The board editor's single identifier panel: icon grid + colour + style. */
export const BoardMarkPanel: React.FC<BoardMarkPanelProps> = ({
    icon,
    onIconChange,
    color,
    colorStyle,
    palette,
    onPaletteChange,
    effectiveColor,
    surface,
    onColorChange,
    onColorStyleChange,
    onRequestClose,
}) => {
    const { t } = useI18n();
    const panelRef = React.useRef<HTMLDivElement | null>(null);
    React.useEffect(() => {
        panelRef.current?.focus();
    }, []);
    const normalizedColor = color?.toLowerCase();
    const [selectedSlot, setSelectedSlot] = React.useState<number | null>(() =>
        normalizedColor === undefined ? null : slotForColor(palette, normalizedColor)
    );
    const [editingSlot, setEditingSlot] = React.useState<number | null>(null);

    // Keep the highlight on the slot that holds the current colour; a colour
    // set or cleared by the parent (for example the dialog's initial seed)
    // updates the selection as well.
    React.useEffect(() => {
        if (normalizedColor === undefined) {
            setSelectedSlot(null);
            return;
        }
        setSelectedSlot((current) => {
            if (current !== null && palette[current]?.toLowerCase() === normalizedColor) {
                return current;
            }
            return slotForColor(palette, normalizedColor);
        });
    }, [normalizedColor, palette]);

    const { activateSlot, setSlotColor, resetSlot, closeSlot } = usePaletteSlots({
        colors: palette,
        selectedSlot,
        editingSlot,
        onSelectedSlotChange: setSelectedSlot,
        onEditingSlotChange: setEditingSlot,
        onColorChange,
        onPaletteChange,
    });

    const selectDefault = () => {
        setSelectedSlot(null);
        setEditingSlot(null);
        onColorChange(undefined);
    };

    const styleOptions: { value: BoardColorStyle | undefined; label: string }[] = [
        { value: undefined, label: t('kanban.boardMarks.styleNone') },
        ...BOARD_COLOR_STYLES.map((value) => ({
            value,
            label:
                value === 'stripe'
                    ? t('kanban.boardMarks.styleStripe')
                    : value === 'tint'
                      ? t('kanban.boardMarks.styleTint')
                      : t('kanban.boardMarks.styleBorder'),
        })),
    ];

    return (
        <Panel
            ref={panelRef}
            role="dialog"
            aria-label={t('kanban.boardMarks.panel')}
            tabIndex={-1}
            onKeyDown={(event) => {
                if (event.key === 'Escape' || event.keyCode === 27) {
                    event.stopPropagation();
                    onRequestClose();
                }
            }}
        >
            <SectionTitle>{t('kanban.boardMarks.iconsLabel')}</SectionTitle>
            <BoardIconGrid selected={icon} onSelect={onIconChange} />

            <SectionTitle>{t('kanban.boardMarks.colorLabel')}</SectionTitle>
            <ColorRow>
                <DefaultColorButton
                    type="button"
                    aria-pressed={normalizedColor === undefined}
                    onClick={selectDefault}
                >
                    {t('kanban.boardMarks.defaultColor')}
                </DefaultColorButton>
                <ColorDots
                    colors={palette}
                    selectedSlot={selectedSlot}
                    editingSlot={editingSlot}
                    onActivate={activateSlot}
                    onSlotColorChange={setSlotColor}
                    onSlotReset={resetSlot}
                    onSlotClose={closeSlot}
                    popupContainer={getNestedPopupContainer}
                />
            </ColorRow>

            <SectionTitle>{t('kanban.boardMarks.styleLabel')}</SectionTitle>
            <StyleGrid>
                {styleOptions.map((option) => {
                    const visual = resolveBoardMarkVisual(effectiveColor, option.value, surface);
                    const previewStyle = {
                        backgroundColor: surface,
                        ...boardMarkSurfaceStyle(visual, option.value),
                    };
                    return (
                        <StyleButton
                            key={option.value ?? 'none'}
                            type="button"
                            aria-pressed={colorStyle === option.value}
                            onClick={() => onColorStyleChange(option.value)}
                        >
                            <StylePreview role="img" aria-hidden="true" style={previewStyle} />
                            {option.label}
                        </StyleButton>
                    );
                })}
            </StyleGrid>
        </Panel>
    );
};

export interface BoardIconGridProps {
    selected: string | undefined;
    onSelect: (icon: string | undefined) => void;
    /** Defaults to the shared registry; injectable to exercise additional sections. */
    options?: readonly BoardIconOption[];
    /** Defaults to the shared ordered section list. */
    sections?: readonly BoardIconSection[];
}

export const BoardIconGrid: React.FC<BoardIconGridProps> = ({
    selected,
    onSelect,
    options = BOARD_ICON_OPTIONS,
    sections = BOARD_ICON_SECTIONS,
}) => {
    const { t } = useI18n();
    const grouped = sections
        .map((section) => ({
            section,
            options: options.filter((option) => option.section === section.key),
        }))
        .filter((group) => group.options.length > 0);
    const renderOption = (option: BoardIconOption) => {
        const Icon = option.Icon;
        return (
            <OptionButton
                key={option.key}
                type="button"
                aria-label={t(option.labelKey)}
                aria-pressed={selected === option.key}
                onClick={() => onSelect(option.key)}
            >
                <Icon />
            </OptionButton>
        );
    };
    const noIcon = (
        <NoIconButton
            type="button"
            aria-pressed={selected === undefined}
            onClick={() => onSelect(undefined)}
        >
            {t('kanban.boardMarks.noIcon')}
        </NoIconButton>
    );

    if (grouped.length <= 1) {
        return (
            <IconGrid>
                {(grouped[0]?.options ?? []).map(renderOption)}
                {noIcon}
            </IconGrid>
        );
    }

    return (
        <>
            {grouped.map((group) => {
                const label = t(group.section.labelKey);
                return (
                    <React.Fragment key={group.section.key}>
                        <SectionTitle>{label}</SectionTitle>
                        <IconGrid role="group" aria-label={label}>
                            {group.options.map(renderOption)}
                        </IconGrid>
                    </React.Fragment>
                );
            })}
            <IconGrid>{noIcon}</IconGrid>
        </>
    );
};
