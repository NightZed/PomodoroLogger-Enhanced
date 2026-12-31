import * as React from 'react';
import styled from 'styled-components';
import {
    BookOutlined,
    BulbOutlined,
    CalendarOutlined,
    CameraOutlined,
    CarOutlined,
    CodeOutlined,
    CoffeeOutlined,
    CustomerServiceOutlined,
    DollarOutlined,
    EditOutlined,
    ExperimentOutlined,
    FlagOutlined,
    GiftOutlined,
    HeartOutlined,
    HomeOutlined,
    LaptopOutlined,
    ProjectOutlined,
    ReadOutlined,
    ShoppingOutlined,
    SmileOutlined,
    StarOutlined,
    TeamOutlined,
    ToolOutlined,
    TrophyOutlined,
} from '@ant-design/icons';
import type { BoardColorStyle } from './type';
import type { PlainMessageKey } from '../../../shared/i18n';
import { isManualBoardColor } from '../../../components/Visualization/boardColors';
import { mix, parseHexColor, type Rgb, relativeLuminance, toHex } from './Card/labelPalette';

/** How much of the board colour is mixed into the surface for the tint style. */
const BOARD_TINT_ALPHA_LIGHT = 0.32;
const BOARD_TINT_ALPHA_DARK = 0.2;
/** How much of the board colour is mixed into the surface for the border style. */
const BOARD_BORDER_ALPHA = 0.5;
/** Width of the left stripe in pixels. */
export const BOARD_STRIPE_WIDTH = 5;
/** Width of the tinted border in pixels. */
export const BOARD_BORDER_WIDTH = 1.5;

export interface BoardIconSection {
    key: string;
    labelKey: PlainMessageKey;
}

/** Ordered icon sections; future sections append here without touching stored keys. */
export const BOARD_ICON_SECTIONS: readonly BoardIconSection[] = [
    { key: 'general', labelKey: 'kanban.boardMarks.iconSections.general' },
];

export interface BoardIconOption {
    key: string;
    labelKey: PlainMessageKey;
    Icon: React.ComponentType<{ style?: React.CSSProperties; 'aria-label'?: string }>;
    /** Section the icon belongs to; sections render in BOARD_ICON_SECTIONS order. */
    section: string;
    /** Optional default colour for card marks when no manual colour is picked. */
    defaultColor?: string;
}

/**
 * The built-in board icons, stored by a stable English key so future icon
 * swaps never migrate existing data. Labels live in the i18n catalogs.
 */
export const BOARD_ICON_OPTIONS: readonly BoardIconOption[] = [
    {
        key: 'read',
        labelKey: 'kanban.boardMarks.icons.read',
        Icon: ReadOutlined,
        section: 'general',
    },
    {
        key: 'idea',
        labelKey: 'kanban.boardMarks.icons.idea',
        Icon: BulbOutlined,
        section: 'general',
    },
    {
        key: 'code',
        labelKey: 'kanban.boardMarks.icons.code',
        Icon: CodeOutlined,
        section: 'general',
    },
    {
        key: 'work',
        labelKey: 'kanban.boardMarks.icons.work',
        Icon: LaptopOutlined,
        section: 'general',
    },
    {
        key: 'life',
        labelKey: 'kanban.boardMarks.icons.life',
        Icon: HomeOutlined,
        section: 'general',
    },
    {
        key: 'health',
        labelKey: 'kanban.boardMarks.icons.health',
        Icon: HeartOutlined,
        section: 'general',
    },
    {
        key: 'focus',
        labelKey: 'kanban.boardMarks.icons.focus',
        Icon: StarOutlined,
        section: 'general',
    },
    {
        key: 'goal',
        labelKey: 'kanban.boardMarks.icons.goal',
        Icon: FlagOutlined,
        section: 'general',
    },
    {
        key: 'project',
        labelKey: 'kanban.boardMarks.icons.project',
        Icon: ProjectOutlined,
        section: 'general',
    },
    {
        key: 'achievement',
        labelKey: 'kanban.boardMarks.icons.achievement',
        Icon: TrophyOutlined,
        section: 'general',
    },
    {
        key: 'rest',
        labelKey: 'kanban.boardMarks.icons.rest',
        Icon: CoffeeOutlined,
        section: 'general',
    },
    {
        key: 'gift',
        labelKey: 'kanban.boardMarks.icons.gift',
        Icon: GiftOutlined,
        section: 'general',
    },
    {
        key: 'team',
        labelKey: 'kanban.boardMarks.icons.team',
        Icon: TeamOutlined,
        section: 'general',
    },
    {
        key: 'shopping',
        labelKey: 'kanban.boardMarks.icons.shopping',
        Icon: ShoppingOutlined,
        section: 'general',
    },
    {
        key: 'study',
        labelKey: 'kanban.boardMarks.icons.study',
        Icon: BookOutlined,
        section: 'general',
    },
    {
        key: 'research',
        labelKey: 'kanban.boardMarks.icons.research',
        Icon: ExperimentOutlined,
        section: 'general',
    },
    {
        key: 'tool',
        labelKey: 'kanban.boardMarks.icons.tool',
        Icon: ToolOutlined,
        section: 'general',
    },
    {
        key: 'writing',
        labelKey: 'kanban.boardMarks.icons.writing',
        Icon: EditOutlined,
        section: 'general',
    },
    {
        key: 'schedule',
        labelKey: 'kanban.boardMarks.icons.schedule',
        Icon: CalendarOutlined,
        section: 'general',
    },
    {
        key: 'finance',
        labelKey: 'kanban.boardMarks.icons.finance',
        Icon: DollarOutlined,
        section: 'general',
    },
    {
        key: 'travel',
        labelKey: 'kanban.boardMarks.icons.travel',
        Icon: CarOutlined,
        section: 'general',
    },
    {
        key: 'music',
        labelKey: 'kanban.boardMarks.icons.music',
        Icon: CustomerServiceOutlined,
        section: 'general',
    },
    {
        key: 'photo',
        labelKey: 'kanban.boardMarks.icons.photo',
        Icon: CameraOutlined,
        section: 'general',
    },
    {
        key: 'mood',
        labelKey: 'kanban.boardMarks.icons.mood',
        Icon: SmileOutlined,
        section: 'general',
    },
];

const BOARD_ICON_BY_KEY = new Map(BOARD_ICON_OPTIONS.map((option) => [option.key, option]));

export const getBoardIconOption = (key: string | undefined): BoardIconOption | undefined =>
    key === undefined ? undefined : BOARD_ICON_BY_KEY.get(key);

/** Validates a hand-picked board colour: opaque six-digit hex only. */
export const normalizeBoardColor = (value: unknown): string | undefined =>
    isManualBoardColor(value) ? value.toLowerCase() : undefined;

export const BOARD_COLOR_STYLES: readonly BoardColorStyle[] = ['stripe', 'tint', 'border'];

/** i18n label of each style, shared by the style picker and the merge dialog previews. */
export const BOARD_COLOR_STYLE_LABEL_KEYS: { [style in BoardColorStyle]: PlainMessageKey } = {
    stripe: 'kanban.boardMarks.styleStripe',
    tint: 'kanban.boardMarks.styleTint',
    border: 'kanban.boardMarks.styleBorder',
};

export const isValidBoardColorStyle = (value: unknown): value is BoardColorStyle =>
    value === 'stripe' || value === 'tint' || value === 'border';

export const normalizeBoardColorStyle = (value: unknown): BoardColorStyle | undefined =>
    isValidBoardColorStyle(value) ? value : undefined;

export interface BoardMarkVisual {
    /** Effective display colour (derived, or the hand-picked colour adapted to the theme). */
    color: string;
    /** Icon colour: the effective colour itself. */
    iconColor: string;
    /** Tinted background for the `tint` style. */
    tintBackground: string;
    /** Stripe colour for the `stripe` style. */
    stripeColor: string;
    /** Border colour for the `border` style. */
    borderColor: string;
}

/**
 * Turns a board colour and style into the concrete colours painted on a given
 * surface. The caller passes the already-adapted effective colour (see
 * `adaptBoardMarkColor`), so the icon and the stripe use it as-is; only the
 * tinted background and the border mix it with the surface. Only the surface
 * has to be supplied, so light, dark and custom themes all go through the
 * same rule.
 */
export function resolveBoardMarkVisual(
    color: string,
    style: BoardColorStyle | undefined,
    surface: string
): BoardMarkVisual {
    const ink = parseHexColor(color);
    const base = parseHexColor(surface);
    if (!ink || !base) {
        return {
            color,
            iconColor: color,
            tintBackground: surface,
            stripeColor: color,
            borderColor: color,
        };
    }

    const contentRgb = parseHexColor(toHex(base)) as Rgb;
    const tintAlpha =
        relativeLuminance(contentRgb) < 0.4 ? BOARD_TINT_ALPHA_DARK : BOARD_TINT_ALPHA_LIGHT;
    const tintRgb = mix(contentRgb, ink, tintAlpha);
    const tintBackground = toHex(tintRgb);

    return {
        color,
        iconColor: color,
        tintBackground,
        stripeColor: color,
        borderColor: toHex(mix(contentRgb, ink, BOARD_BORDER_ALPHA)),
    };
}

/**
 * Surface-level CSS for a board mark. `tint` fills the surface, `border` draws
 * an inset ring and `stripe` an inset left bar, so no style changes the box
 * size (the grid and table stay put).
 */
export function boardMarkSurfaceStyle(
    visual: BoardMarkVisual,
    style: BoardColorStyle | undefined
): React.CSSProperties {
    if (style === 'tint') {
        return { backgroundColor: visual.tintBackground };
    }
    if (style === 'border') {
        return { boxShadow: `inset 0 0 0 ${BOARD_BORDER_WIDTH}px ${visual.borderColor}` };
    }
    if (style === 'stripe') {
        return { boxShadow: `inset ${BOARD_STRIPE_WIDTH}px 0 0 0 ${visual.stripeColor}` };
    }
    return {};
}

export interface ResolvedBoardMark {
    style: BoardColorStyle | undefined;
    visual: BoardMarkVisual;
    surfaceStyle: React.CSSProperties;
}

/**
 * One-step resolution used by the surfaces that paint the style: validates
 * the board's style, takes the effective display colour from `colorOf` (which
 * already accounts for a hand-picked colour) and computes the concrete colours
 * for the surface it is painted on.
 */
export function resolveBoardMark(
    board: { name: string; colorStyle?: unknown },
    colorOf: (boardName: string | undefined) => string,
    surface: string
): ResolvedBoardMark {
    const style = normalizeBoardColorStyle(board.colorStyle);
    const visual = resolveBoardMarkVisual(colorOf(board.name), style, surface);
    return { style, visual, surfaceStyle: boardMarkSurfaceStyle(visual, style) };
}

const MarkIconBox = styled.span`
    display: inline-flex;
    align-items: center;
    flex: none;
    line-height: 1;
`;

/** Decorative board icon: screen readers read the board name instead. */
export const BoardMarkIcon: React.FC<{
    icon?: string;
    color: string;
    size?: number;
}> = ({ icon, color, size = 17 }) => {
    const option = getBoardIconOption(icon);
    if (!option) {
        return null;
    }
    const Icon = option.Icon;
    return (
        <MarkIconBox aria-hidden="true">
            <Icon aria-label={option.key} style={{ color, fontSize: size }} />
        </MarkIconBox>
    );
};
