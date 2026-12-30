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
import { mix, parseHexColor, type Rgb, relativeLuminance, toHex } from './Card/labelPalette';

/** How much of the board colour is mixed into the surface for the tint style. */
const BOARD_TINT_ALPHA_LIGHT = 0.08;
const BOARD_TINT_ALPHA_DARK = 0.15;
/** How much of the board colour is mixed into the surface for the border style. */
const BOARD_BORDER_ALPHA = 0.5;
/** Width of the left stripe in pixels. */
export const BOARD_STRIPE_WIDTH = 5;
/** Width of the tinted border in pixels. */
export const BOARD_BORDER_WIDTH = 1.5;

export interface BoardIconOption {
    key: string;
    labelKey: PlainMessageKey;
    Icon: React.ComponentType;
}

/**
 * The built-in board icons, stored by a stable English key so future icon
 * swaps never migrate existing data. Labels live in the i18n catalogs.
 */
export const BOARD_ICON_OPTIONS: readonly BoardIconOption[] = [
    { key: 'read', labelKey: 'kanban.boardMarks.icons.read', Icon: ReadOutlined },
    { key: 'idea', labelKey: 'kanban.boardMarks.icons.idea', Icon: BulbOutlined },
    { key: 'code', labelKey: 'kanban.boardMarks.icons.code', Icon: CodeOutlined },
    { key: 'work', labelKey: 'kanban.boardMarks.icons.work', Icon: LaptopOutlined },
    { key: 'life', labelKey: 'kanban.boardMarks.icons.life', Icon: HomeOutlined },
    { key: 'health', labelKey: 'kanban.boardMarks.icons.health', Icon: HeartOutlined },
    { key: 'focus', labelKey: 'kanban.boardMarks.icons.focus', Icon: StarOutlined },
    { key: 'goal', labelKey: 'kanban.boardMarks.icons.goal', Icon: FlagOutlined },
    { key: 'project', labelKey: 'kanban.boardMarks.icons.project', Icon: ProjectOutlined },
    { key: 'achievement', labelKey: 'kanban.boardMarks.icons.achievement', Icon: TrophyOutlined },
    { key: 'rest', labelKey: 'kanban.boardMarks.icons.rest', Icon: CoffeeOutlined },
    { key: 'gift', labelKey: 'kanban.boardMarks.icons.gift', Icon: GiftOutlined },
    { key: 'team', labelKey: 'kanban.boardMarks.icons.team', Icon: TeamOutlined },
    { key: 'shopping', labelKey: 'kanban.boardMarks.icons.shopping', Icon: ShoppingOutlined },
    { key: 'study', labelKey: 'kanban.boardMarks.icons.study', Icon: BookOutlined },
    { key: 'research', labelKey: 'kanban.boardMarks.icons.research', Icon: ExperimentOutlined },
    { key: 'tool', labelKey: 'kanban.boardMarks.icons.tool', Icon: ToolOutlined },
    { key: 'writing', labelKey: 'kanban.boardMarks.icons.writing', Icon: EditOutlined },
    { key: 'schedule', labelKey: 'kanban.boardMarks.icons.schedule', Icon: CalendarOutlined },
    { key: 'finance', labelKey: 'kanban.boardMarks.icons.finance', Icon: DollarOutlined },
    { key: 'travel', labelKey: 'kanban.boardMarks.icons.travel', Icon: CarOutlined },
    { key: 'music', labelKey: 'kanban.boardMarks.icons.music', Icon: CustomerServiceOutlined },
    { key: 'photo', labelKey: 'kanban.boardMarks.icons.photo', Icon: CameraOutlined },
    { key: 'mood', labelKey: 'kanban.boardMarks.icons.mood', Icon: SmileOutlined },
];

const BOARD_ICON_BY_KEY = new Map(BOARD_ICON_OPTIONS.map((option) => [option.key, option]));

export const getBoardIconOption = (key: string | undefined): BoardIconOption | undefined =>
    key === undefined ? undefined : BOARD_ICON_BY_KEY.get(key);

const OPAQUE_HEX = /^#[0-9a-f]{6}$/i;

/** Validates a hand-picked board colour: opaque six-digit hex only. */
export const isValidBoardColor = (value: unknown): value is string =>
    typeof value === 'string' && OPAQUE_HEX.test(value);

export const normalizeBoardColor = (value: unknown): string | undefined =>
    isValidBoardColor(value) ? value.toLowerCase() : undefined;

export const BOARD_COLOR_STYLES: readonly BoardColorStyle[] = ['stripe', 'tint', 'border'];

export const isValidBoardColorStyle = (value: unknown): value is BoardColorStyle =>
    value === 'stripe' || value === 'tint' || value === 'border';

export const normalizeBoardColorStyle = (value: unknown): BoardColorStyle | undefined =>
    isValidBoardColorStyle(value) ? value : undefined;

export interface BoardMarkEntry {
    name: string;
    color?: string;
    colorStyle?: BoardColorStyle;
}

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
 * `adaptBoardColor`), so the icon and the stripe use it as-is; only the tinted
 * background and the border mix it with the surface. Only the surface has to
 * be supplied, so light, dark and custom themes all go through the same rule.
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

/**
 * Table cells receive the mark individually: a tinted row fills every cell,
 * while stripe and border draw per-cell edges (the outer columns close the
 * ring). Inline `boxShadow` keeps the layout unchanged.
 */
export function boardMarkCellStyle(
    visual: BoardMarkVisual,
    style: BoardColorStyle | undefined,
    edge: { first: boolean; last: boolean }
): React.CSSProperties {
    if (style === 'tint') {
        return { backgroundColor: visual.tintBackground };
    }
    if (style === 'stripe') {
        return edge.first
            ? { boxShadow: `inset ${BOARD_STRIPE_WIDTH}px 0 0 0 ${visual.stripeColor}` }
            : {};
    }
    if (style === 'border') {
        const shadows: string[] = [
            `inset 0 ${BOARD_BORDER_WIDTH}px 0 0 ${visual.borderColor}`,
            `inset 0 -${BOARD_BORDER_WIDTH}px 0 0 ${visual.borderColor}`,
        ];
        if (edge.first) {
            shadows.push(`inset ${BOARD_BORDER_WIDTH}px 0 0 0 ${visual.borderColor}`);
        }
        if (edge.last) {
            shadows.push(`inset -${BOARD_BORDER_WIDTH}px 0 0 0 ${visual.borderColor}`);
        }
        return { boxShadow: shadows.join(', ') };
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
    board: { name: string; color?: string; colorStyle?: unknown },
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
        <MarkIconBox aria-hidden="true" style={{ color, fontSize: size }}>
            <Icon />
        </MarkIconBox>
    );
};
