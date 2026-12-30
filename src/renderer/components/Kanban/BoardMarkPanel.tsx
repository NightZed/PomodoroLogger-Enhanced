import * as React from 'react';
import styled from 'styled-components';
import { ColorPicker } from 'antd';
import { useI18n } from '../../i18n';
import { getPopupContainer } from '../popupLayer';
import { LABEL_COLORS } from './Card/labelPalette';
import type { BoardColorStyle } from './type';
import {
    BOARD_COLOR_STYLES,
    BOARD_ICON_OPTIONS,
    boardMarkSurfaceStyle,
    resolveBoardMarkVisual,
} from './boardMarks';

/**
 * The colour panel inside the board mark popover nests another antd portal
 * (the picker). Mounting it inside the popover node keeps a click in the
 * picker from counting as an outside click and closing the popover.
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
    gap: 6px;
`;

const DefaultColorButton = styled.button`
    height: 24px;
    padding: 0 8px;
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

const SwatchButton = styled.button<{ $color: string }>`
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid transparent;
    background-color: ${({ $color }) => $color};
    box-sizing: border-box;
    cursor: pointer;

    &[aria-pressed='true'] {
        border-color: var(--pl-text);
    }
`;

const CustomColorButton = styled.button<{ $color: string }>`
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 50%;
    border: 1px dashed var(--pl-text-tertiary);
    background-color: ${({ $color }) => $color};
    box-sizing: border-box;
    cursor: pointer;

    &:hover {
        border-color: var(--pl-text);
        border-style: solid;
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

interface MarkPanelSectionsProps {
    /** Icons (or, for a card, the priority choices) rendered at the top. */
    topSection: React.ReactNode;
    color: string | undefined;
    colorStyle: BoardColorStyle | undefined;
    /** Colour shown in previews when no colour has been picked by hand. */
    effectiveColor: string;
    /** Surface the previews are painted on. */
    surface: string;
    onColorChange: (color: string | undefined) => void;
    onColorStyleChange: (style: BoardColorStyle | undefined) => void;
    onRequestClose: () => void;
}

export const MarkColorStyleSections: React.FC<MarkPanelSectionsProps> = ({
    topSection,
    color,
    colorStyle,
    effectiveColor,
    surface,
    onColorChange,
    onColorStyleChange,
    onRequestClose,
}) => {
    const { t } = useI18n();
    const [customOpen, setCustomOpen] = React.useState(false);
    const normalizedColor = color?.toLowerCase();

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
            role="dialog"
            aria-label={t('kanban.boardMarks.panel')}
            onKeyDown={(event) => {
                if (event.key === 'Escape' || event.keyCode === 27) {
                    event.stopPropagation();
                    onRequestClose();
                }
            }}
        >
            <SectionTitle>{t('kanban.boardMarks.iconsLabel')}</SectionTitle>
            {topSection}

            <SectionTitle>{t('kanban.boardMarks.colorLabel')}</SectionTitle>
            <ColorRow>
                <DefaultColorButton
                    type="button"
                    aria-pressed={normalizedColor === undefined}
                    onClick={() => onColorChange(undefined)}
                >
                    {t('kanban.boardMarks.defaultColor')}
                </DefaultColorButton>
                {LABEL_COLORS.map((preset, index) => (
                    <SwatchButton
                        key={preset}
                        type="button"
                        $color={preset}
                        aria-label={t('kanban.boardMarks.presetColor', index + 1)}
                        aria-pressed={normalizedColor === preset.toLowerCase()}
                        onClick={() => onColorChange(preset.toLowerCase())}
                    />
                ))}
                <ColorPicker
                    value={normalizedColor ?? effectiveColor}
                    open={customOpen}
                    trigger="click"
                    format="hex"
                    disabledAlpha
                    disabledFormat
                    destroyOnHidden
                    getPopupContainer={getNestedPopupContainer}
                    onOpenChange={(next) => {
                        if (!next) {
                            setCustomOpen(false);
                        }
                    }}
                    onChangeComplete={(value) => onColorChange(value.toHexString().toLowerCase())}
                >
                    <CustomColorButton
                        type="button"
                        $color={normalizedColor ?? effectiveColor}
                        aria-label={t('kanban.boardMarks.customColor')}
                        onClick={(event) => {
                            event.stopPropagation();
                            setCustomOpen(true);
                        }}
                    />
                </ColorPicker>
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
                            <StylePreview aria-hidden="true" style={previewStyle} />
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
}

export const BoardIconGrid: React.FC<BoardIconGridProps> = ({ selected, onSelect }) => {
    const { t } = useI18n();
    return (
        <IconGrid>
            {BOARD_ICON_OPTIONS.map((option) => {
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
            })}
            <NoIconButton
                type="button"
                aria-pressed={selected === undefined}
                onClick={() => onSelect(undefined)}
            >
                {t('kanban.boardMarks.noIcon')}
            </NoIconButton>
        </IconGrid>
    );
};

export interface BoardMarkPanelProps {
    icon: string | undefined;
    color: string | undefined;
    colorStyle: BoardColorStyle | undefined;
    effectiveColor: string;
    surface: string;
    onIconChange: (icon: string | undefined) => void;
    onColorChange: (color: string | undefined) => void;
    onColorStyleChange: (style: BoardColorStyle | undefined) => void;
    onRequestClose: () => void;
}

/** The board editor's single identifier panel: icon grid + colour + style. */
export const BoardMarkPanel: React.FC<BoardMarkPanelProps> = ({ icon, onIconChange, ...rest }) => (
    <MarkColorStyleSections
        topSection={<BoardIconGrid selected={icon} onSelect={onIconChange} />}
        {...rest}
    />
);
