import { EChartsOption, SeriesOption } from 'echarts';
import ReactEcharts from 'echarts-for-react';
import * as React from 'react';
import {
    DARK_TREEMAP_COLORS,
    LIGHT_TREEMAP_COLORS,
    ThemeTokens,
} from '../../../renderer/theme/tokens';
import { useThemeTokens } from '../../../renderer/theme/useThemeTokens';
import { useI18n } from '../../../renderer/i18n';
import { createTranslator } from '../../../shared/i18n';
import { roundHours } from '../../../shared/hours';
import type { Language } from '../../../shared/i18n';
import { createBoardColorOf, BoardColorOf, BoardColorSource } from '../boardColors';

export interface Props {
    width?: number;
    height?: number;
    boardData: { name: string; value: number }[];
    appData: { name: string; value: number }[];
    /**
     * The real totals, before the per-entry rounding that produced the data
     * arrays. Supplying them keeps the two titles in line with the calendar
     * and the total badge; without them the titles fall back to summing the
     * arrays, which can be off by the entries that rounded to zero. The block
     * shares do not use these — they divide by the blocks the panel draws, so
     * they add up to 100%.
     */
    boardTotal?: number;
    appTotal?: number;
    /**
     * How many pomodoro records the two panels describe. When supplied, each
     * panel's subtitle appends it in parentheses next to the hours total
     * ("11.3 h (25)"); both panels share the same record set, so both show the
     * same number.
     */
    pomodoroCount?: number;
    onBoardClick?: (board: string) => void;
    showAllApplications?: boolean;
    /**
     * Board map behind the board colors. Supplying it keeps a board's block
     * the same color as its strip in `BoardTimeline`, and keeps that color
     * when the board's rank (and therefore its position) changes.
     */
    boards?: BoardColorSource;
    /** Whether hand-picked board colours override the derived palette. */
    useManualBoardColors?: boolean;
}

interface TreemapItem {
    name: string;
    value: number;
    children?: TreemapItem[];
}

export const BOARD_SERIES_NAME = 'Board Hours';
export const APP_SERIES_NAME = 'Application Hours';
export const APPLICATIONS_OTHER_NAME = 'Others';
/** The two panels meet here: each one spans 49% with a 2% gutter between. */
const PANEL_DIVIDE = '51%';
/** Below the two title/subtitle blocks. */
const PANEL_TOP = 44;
const MIN_READABLE_AREA = 2200;
const MIN_SQUARE_RATIO = 1.15;
const MAX_SQUARE_RATIO = 2.25;
/**
 * Corner radius, in canvas pixels, for every treemap block. Must stay above
 * `borderWidth` (1px) so the rounded corner is not eaten by the page-colored
 * seam; blocks too small for it are clamped by zrender, never distorted.
 */
const BLOCK_RADIUS = 4;
const sumHours = (data: { value: number }[]): number =>
    data.reduce((sum, item) => sum + item.value, 0);

const percentOf = (value: number, total: number): number => (total > 0 ? (value / total) * 100 : 0);

const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

function getApplicationDisplayData(
    data: { name: string; value: number }[],
    width: number,
    height: number,
    showAll: boolean
): TreemapItem[] {
    if (data.length < 2 || width <= 0 || height <= 0) {
        return data;
    }

    const total = sumHours(data);
    const minimumShare = total > 0 ? MIN_READABLE_AREA / (width * height) : 0;
    const visible: TreemapItem[] = [];
    let otherValue = 0;

    for (const item of data) {
        if (item.value / total < minimumShare) {
            otherValue += item.value;
        } else {
            visible.push(item);
        }
    }

    if (otherValue === 0) {
        return data;
    }

    return [
        ...visible,
        {
            name: APPLICATIONS_OTHER_NAME,
            value: otherValue,
            ...(showAll
                ? {
                      children: data.filter((item) => item.value / total < minimumShare),
                  }
                : {}),
        },
    ];
}

export function getSquareRatio(
    data: { name: string; value: number }[],
    width: number,
    height: number
): number {
    const total = sumHours(data);
    const largestShare = total > 0 ? Math.max(...data.map((item) => item.value)) / total : 0;
    const panelAspect = height > 0 ? width / height : 1;
    const aspectBias = clamp(panelAspect, 0.75, 2.5) * 0.3;
    const dominantBlockPenalty = largestShare * 0.8;

    return clamp(1.25 + aspectBias - dominantBlockPenalty, MIN_SQUARE_RATIO, MAX_SQUARE_RATIO);
}

/**
 * `params.value` is the raw data value, which a treemap node may carry as a
 * plain number or as a dimension array depending on how the tree was built.
 */
const nodeValue = (params: any): number =>
    Array.isArray(params.value) ? params.value[0] : Number(params.value);

/**
 * ECharts' `{d}` percent placeholder is pie-series specific and stays empty
 * for treemaps, so each panel formats percentages against the sum of the
 * blocks it draws. That sum is what the reader can add up on screen, so the
 * shares close on 100%; dividing by the real total only leaked the 0.01 h
 * rounding step as a few tenths of a percent of noise.
 * The hours sit next to the share so a block reads the spend without needing
 * a hover, and they use one decimal to match the panel totals above.
 * Blocks too small for two lines get ellipsized by the treemap's built-in
 * label truncation, which is what keeps a crowded period readable.
 */
function labelFormatter(blockSum: number) {
    return (params: any) => {
        const value = nodeValue(params);
        return `${params.name}\n${value.toFixed(1)} h (${percentOf(value, blockSum).toFixed(1)}%)`;
    };
}

/** Same denominator as the labels, so a block reads one share in both places. */
function tooltipFormatter(boardBlockSum: number, appBlockSum: number) {
    return (params: any) => {
        const value = nodeValue(params);
        const blockSum = params.seriesIndex === 0 ? boardBlockSum : appBlockSum;
        const percent = percentOf(value, blockSum).toFixed(1);
        // `roundHours` absorbs the float drift of the merged "Others" sum
        // (0.1 + 0.2 = 0.30000000000000004). The label hides that behind
        // `toFixed(1)`, but the tooltip prints the value as-is.
        return `${params.marker}${params.name}: ${roundHours(value)} h (${percent}%)`;
    };
}

/**
 * One rectangle per board/app, area proportional to hours spent, so the
 * panels scale to any number of entries without the labels colliding.
 * For the application panel `data` is already the display data (small apps
 * merged into "Others"); `blockSum` is its total either way, so the labels
 * and the tooltip divide by the same number.
 */
function treemapSeries(
    name: string,
    data: { name: string; value: number }[],
    blockSum: number,
    position: { left: number | string; top: number; right: number | string; bottom: number },
    tokens: ThemeTokens,
    width: number,
    height: number,
    colorOf?: BoardColorOf
): SeriesOption {
    const colors =
        tokens.treemapColors ??
        (tokens.base === 'dark' ? DARK_TREEMAP_COLORS : LIGHT_TREEMAP_COLORS);
    // A per-block color replaces the position-based `levels` palette: two
    // boards that swap ranks must not swap colors.
    const coloredData =
        colorOf === undefined
            ? data
            : data.map((item) => ({ ...item, itemStyle: { color: colorOf(item.name) } }));

    return {
        name,
        type: 'treemap',
        ...position,
        animation: true,
        animationDuration: 100,
        animationDurationUpdate: 500,
        animationEasing: 'cubicOut',
        // A statistics panel, not an explorable tree: no pan, no zoom-to-node,
        // no breadcrumb. The History view already offers its own filtering.
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        squareRatio: getSquareRatio(data, width, height),
        levels: [
            {
                color: colors,
            },
            {
                color: colors,
            },
        ],
        label: {
            show: true,
            formatter: labelFormatter(blockSum),
            color: tokens.text,
            fontSize: 12,
            lineHeight: 16,
            // textShadowColor: 'rgba(0, 0, 0, 0.45)',
            // textShadowBlur: 2,
        },
        itemStyle: {
            // Page-colored seams between the blocks read as gaps in both themes.
            borderColor: tokens.bg,
            borderWidth: 1,
            // Rounded corners on every block; ECharts clamps the radius on
            // blocks narrower than 2x the radius, so tiny ones stay intact.
            borderRadius: BLOCK_RADIUS,
        },
        data: coloredData,
    };
}

/** "11.3 h", with the shared record count appended when the caller supplied it. */
const panelTotalSubtext = (total: number, pomodoroCount?: number): string => {
    const hours = `${roundHours(total).toFixed(1)} h`;
    return pomodoroCount === undefined ? hours : `${hours} (${pomodoroCount})`;
};

/**
 * Exported for tests; the component itself only wires it to echarts-for-react.
 */
export function getOption(
    props: Props,
    tokens: ThemeTokens,
    language: Language = 'en'
): EChartsOption {
    const t = createTranslator(language);
    const width = props.width ?? 800;
    const height = props.height ?? 400;
    const panelWidth = width * 0.49;
    const panelHeight = Math.max(0, height - PANEL_TOP);
    const boardTotal = props.boardTotal ?? sumHours(props.boardData);
    const appTotal = props.appTotal ?? sumHours(props.appData);
    // Small apps merge into "Others", which moves hours between blocks but
    // never out of the panel. The panels and their sums are computed once here
    // so the labels and the tooltip divide by the same number.
    const boardBlocks = props.boardData;
    const appBlocks = getApplicationDisplayData(
        props.appData,
        panelWidth,
        panelHeight,
        props.showAllApplications ?? false
    );
    const boardBlockSum = sumHours(boardBlocks);
    const appBlockSum = sumHours(appBlocks);
    const panelTitle = {
        textStyle: { color: tokens.text, fontSize: 14 },
        subtextStyle: { color: tokens.textSecondary, fontSize: 12 },
    };
    // Only the board panel takes the shared palette: application blocks are
    // informational and were never tied to a board. Without a board map there
    // is nothing to key colors on, so the position-based levels stay in charge.
    const boardColorOf =
        props.boards === undefined
            ? undefined
            : createBoardColorOf(props.boards, tokens, {
                  useManualColors: props.useManualBoardColors,
              });

    return {
        title: [
            {
                text: t('chart.treemap.boards'),
                // `roundHours` first: a panel total of 11.249999999999998
                // must print 11.3, the same way the calendar widget does.
                subtext: panelTotalSubtext(boardTotal, props.pomodoroCount),
                left: 0,
                top: 0,
                ...panelTitle,
            },
            {
                text: t('chart.treemap.applications'),
                subtext: panelTotalSubtext(appTotal, props.pomodoroCount),
                left: PANEL_DIVIDE,
                top: 0,
                ...panelTitle,
            },
        ],
        tooltip: {
            trigger: 'item',
            // The tooltip is rendered as HTML, so it can use the `--pl-*` CSS
            // custom properties directly because the tooltip is rendered as HTML.
            formatter: tooltipFormatter(boardBlockSum, appBlockSum),
            backgroundColor: 'var(--pl-bg-elevated)',
            borderColor: 'var(--pl-border)',
            textStyle: {
                color: 'var(--pl-text)',
            },
            extraCssText: 'box-shadow: 0 2px 8px var(--pl-shadow);',
        },
        series: [
            treemapSeries(
                BOARD_SERIES_NAME,
                boardBlocks,
                boardBlockSum,
                { left: 0, top: PANEL_TOP, right: PANEL_DIVIDE, bottom: 0 },
                tokens,
                panelWidth,
                panelHeight,
                boardColorOf
            ),
            treemapSeries(
                APP_SERIES_NAME,
                appBlocks,
                appBlockSum,
                { left: PANEL_DIVIDE, top: PANEL_TOP, right: 0, bottom: 0 },
                tokens,
                panelWidth,
                panelHeight
            ),
        ],
    };
}

/**
 * Two side-by-side treemaps on the History page: boards on the left,
 * applications on the right, each block's area showing its share of the time.
 * Clicking a board block filters the view to it.
 */
export const TimeTreemap: React.FC<Props> = (props: Props) => {
    const { tokens } = useThemeTokens();
    const { language } = useI18n();
    const { boardData, appData, boardTotal, appTotal, onBoardClick } = props;
    const { width = 800, height = 400 } = props;
    const [showAllApplications, setShowAllApplications] = React.useState(false);
    const option = React.useMemo(
        () =>
            getOption(
                {
                    boardData,
                    appData,
                    boardTotal,
                    appTotal,
                    pomodoroCount: props.pomodoroCount,
                    width,
                    height,
                    showAllApplications,
                    boards: props.boards,
                    useManualBoardColors: props.useManualBoardColors,
                },
                tokens,
                language
            ),
        [
            boardData,
            appData,
            boardTotal,
            appTotal,
            props.pomodoroCount,
            props.boards,
            props.useManualBoardColors,
            width,
            height,
            showAllApplications,
            tokens,
            language,
        ]
    );

    // Only the board panel filters the view; app blocks are informational.
    const onEvents = React.useMemo(
        () => ({
            click: (params: any) => {
                if (params.seriesIndex === 0 && onBoardClick) {
                    onBoardClick(String(params.name));
                }
                if (params.seriesIndex === 1) {
                    setShowAllApplications(params.name === APPLICATIONS_OTHER_NAME);
                }
            },
        }),
        [onBoardClick]
    );

    return (
        <ReactEcharts
            option={option}
            lazyUpdate={true}
            onEvents={onEvents}
            style={{ width, height }}
        />
    );
};
