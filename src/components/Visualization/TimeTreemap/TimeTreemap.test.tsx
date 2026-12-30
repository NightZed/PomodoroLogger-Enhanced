import React from 'react';
import { act, render } from '@testing-library/react';

// The real wrapper imports echarts at runtime, which cannot render under
// jsdom; the stub captures the props so the click wiring can be asserted.
let capturedProps: any = null;
jest.mock('echarts-for-react', () => ({
    __esModule: true,
    default: (props: any) => {
        capturedProps = props;
        return null;
    },
}));

import {
    getOption,
    getSquareRatio,
    Props,
    BOARD_SERIES_NAME,
    APP_SERIES_NAME,
    APPLICATIONS_OTHER_NAME,
    TimeTreemap,
} from './TimeTreemap';
import { lightTokens, darkTokens } from '../../../renderer/theme/tokens';

const props = (overrides: Partial<Props> = {}): Props => ({
    boardData: [
        { name: 'Board A', value: 30 },
        { name: 'Board B', value: 10 },
    ],
    appData: [
        { name: 'Code', value: 25 },
        { name: 'Browser', value: 15 },
    ],
    ...overrides,
});

const BOARD_TOTAL = 40;
const APP_TOTAL = 40;

describe('TimeTreemap option', () => {
    it('prints the supplied totals instead of summing the rounded entries', () => {
        const option = getOption(
            props({
                boardData: [{ name: 'Board A', value: 11.25 }],
                // The rounded entries lost the short-lived apps.
                appData: [{ name: 'Code', value: 11.19 }],
                boardTotal: 11.25,
                appTotal: 11.25,
            }),
            lightTokens
        ) as any;

        expect(option.title[0].subtext).toBe('11.3 h');
        expect(option.title[1].subtext).toBe('11.3 h');
    });

    it('divides the shares by the blocks so they add up to 100%', () => {
        // Regression: dividing by the real total printed 50.0% + 49.8% = 99.8%
        // while the blocks themselves add up to 22.45 h.
        const boardData = [
            { name: 'A', value: 11.25 },
            { name: 'B', value: 11.2 },
        ];
        const option = getOption(props({ boardData, boardTotal: 22.5 }), lightTokens) as any;
        const label = option.series[0].label.formatter;

        expect(label({ name: 'A', value: 11.25 })).toBe('A\n11.3 h (50.1%)');
        expect(label({ name: 'B', value: 11.2 })).toBe('B\n11.2 h (49.9%)');
    });

    it('gives a block the same share in its label and its tooltip', () => {
        // If the two ever sum the panel separately, differing addition order
        // can land on either side of a x.x5 rounding boundary.
        const boardData = [
            { name: 'A', value: 11.25 },
            { name: 'B', value: 11.2 },
        ];
        const option = getOption(props({ boardData, boardTotal: 22.5 }), lightTokens) as any;

        expect(option.series[0].label.formatter({ name: 'A', value: 11.25 })).toBe(
            'A\n11.3 h (50.1%)'
        );
        expect(
            option.tooltip.formatter({ seriesIndex: 0, name: 'A', value: 11.25, marker: '' })
        ).toBe('A: 11.25 h (50.1%)');
    });

    it('falls back to the entry sum when no totals are supplied', () => {
        const option = getOption(
            props({ boardData: [{ name: 'A', value: 1.25 }], appData: [] }),
            lightTokens
        ) as any;

        expect(option.title[0].subtext).toBe('1.3 h');
    });

    it('lays the two treemap panels side by side filling the canvas', () => {
        const option = getOption(props(), lightTokens) as any;
        const [boards, apps] = option.series;

        expect([boards.type, apps.type]).toEqual(['treemap', 'treemap']);
        expect([boards.name, apps.name]).toEqual([BOARD_SERIES_NAME, APP_SERIES_NAME]);

        // Both panels span the full height; the right one starts where the
        // left one ends (PANEL_DIVIDE), so no space is wasted.
        expect([boards.left, boards.right]).toEqual([0, '51%']);
        expect([apps.left, apps.right]).toEqual(['51%', 0]);
        expect([boards.bottom, apps.bottom]).toEqual([0, 0]);

        // A statistics panel, not an explorable tree: no pan, no zoom-to-node,
        // no breadcrumb. The History view already offers its own filtering.
        for (const series of option.series) {
            expect([series.roam, series.nodeClick, series.breadcrumb]).toEqual([
                false,
                false,
                { show: false },
            ]);
        }
    });

    it('paints both panel levels from one theme palette', () => {
        // Without a board map the blocks are colored by `levels`. Both levels
        // share a palette so expanding the "Others" block keeps every child on
        // the same fill as its parent, and the dark theme never paints the
        // near-white light palette onto a dark canvas.
        const paletteOf = (tokens: typeof lightTokens, index: number) =>
            (getOption(props(), tokens) as any).series[index].levels.map(
                (level: any) => level.color
            );
        const lightBoards = paletteOf(lightTokens, 0);
        const lightApps = paletteOf(lightTokens, 1);

        expect(lightBoards).toEqual([lightBoards[0], lightBoards[0]]);
        expect(lightApps).toEqual([lightApps[0], lightApps[0]]);
        expect(paletteOf(darkTokens, 0)).not.toEqual(lightBoards);
    });

    it('keeps a board on the same color when its rank changes', () => {
        // Colors used to come from the block's position in the value-sorted
        // list, so a board swapped colors as soon as it gained hours — and
        // disagreed with the timeline strip that points at it.
        const boards = {
            a: { name: 'Board A', createdTime: 1 },
            b: { name: 'Board B', createdTime: 2 },
        };
        const colorOfBlock = (option: any, name: string) =>
            option.series[0].data.find((item: any) => item.name === name).itemStyle.color;
        const rankedAFirst = getOption(props({ boards }), lightTokens) as any;
        const rankedBFirst = getOption(
            props({
                boards,
                boardData: [
                    { name: 'Board B', value: 30 },
                    { name: 'Board A', value: 10 },
                ],
            }),
            lightTokens
        ) as any;

        expect(colorOfBlock(rankedAFirst, 'Board A')).toBe(colorOfBlock(rankedBFirst, 'Board A'));
        expect(colorOfBlock(rankedAFirst, 'Board B')).not.toBe(
            colorOfBlock(rankedAFirst, 'Board A')
        );
    });

    it('uses hand-picked board colors unless the switch is turned off', () => {
        const boards = { a: { name: 'Board A', createdTime: 1, color: '#f2d600' } };
        const boardData = [{ name: 'Board A', value: 10 }];
        const colorOfBlock = (option: any, name: string) =>
            option.series[0].data.find((item: any) => item.name === name).itemStyle.color;

        const withColor = getOption(props({ boards, boardData }), lightTokens) as any;
        const withoutColor = getOption(
            props({ boards, boardData, useManualBoardColors: false }),
            lightTokens
        ) as any;

        // Tree colors keep their own readable-text rule: the bright yellow is
        // slightly dimmed, not pushed into the board-mark 3:1 band.
        expect(colorOfBlock(withColor, 'Board A')).toBe('#efd300');
        expect(colorOfBlock(withoutColor, 'Board A')).not.toBe('#efd300');
    });

    it('titles each panel with its total hours', () => {
        const option = getOption(props(), darkTokens) as any;

        expect(option.title[0].text).toBe('Boards');
        expect(option.title[0].subtext).toBe(`${BOARD_TOTAL.toFixed(1)} h`);
        expect(option.title[1].text).toBe('Applications');
        expect(option.title[1].subtext).toBe(`${APP_TOTAL.toFixed(1)} h`);
        // Canvas text cannot resolve var(), so real token colors are used.
        expect(option.title[0].textStyle.color).toBe(darkTokens.text);
        expect(option.title[0].subtextStyle.color).toBe(darkTokens.textSecondary);
    });

    it('appends the shared pomodoro count to both panel subtitles', () => {
        const option = getOption(props({ pomodoroCount: 25 }), darkTokens) as any;

        expect(option.title[0].subtext).toBe(`${BOARD_TOTAL.toFixed(1)} h (25)`);
        expect(option.title[1].subtext).toBe(`${APP_TOTAL.toFixed(1)} h (25)`);
    });

    it('labels each block with its hours and share of the panel’s blocks', () => {
        const option = getOption(props(), lightTokens) as any;
        const boardLabel = option.series[0].label.formatter;
        const appLabel = option.series[1].label.formatter;

        expect(option.series[0].label.lineHeight).toBe(16);
        expect(option.series[1].label.lineHeight).toBe(16);
        expect(boardLabel({ name: 'Board A', value: 30 })).toBe('Board A\n30.0 h (75.0%)');
        expect(boardLabel({ name: 'Board B', value: 10 })).toBe('Board B\n10.0 h (25.0%)');
        expect(appLabel({ name: 'Code', value: 25 })).toBe('Code\n25.0 h (62.5%)');
    });

    it('computes the label percent against each panel’s own blocks', () => {
        // Both panels happen to sum to 40 h in `props()`; make them differ so
        // a formatter that mixed the two sums would fail.
        const option = getOption(
            props({ boardData: [{ name: 'Solo', value: 20 }] }),
            lightTokens
        ) as any;
        const boardLabel = option.series[0].label.formatter;
        const appLabel = option.series[1].label.formatter;

        expect(boardLabel({ name: 'Solo', value: 20 })).toBe('Solo\n20.0 h (100.0%)');
        expect(appLabel({ name: 'Code', value: 25 })).toBe('Code\n25.0 h (62.5%)');
    });

    it('tolerates dimension-array values from the treemap tree', () => {
        const option = getOption(props(), lightTokens) as any;

        expect(option.series[0].label.formatter({ name: 'Board A', value: [30] })).toBe(
            'Board A\n30.0 h (75.0%)'
        );
    });

    it('shows hours and percent in the tooltip against the right panel’s blocks', () => {
        const option = getOption(
            props({ boardData: [{ name: 'Solo', value: 20 }] }),
            lightTokens
        ) as any;
        const { formatter } = option.tooltip;

        // seriesIndex 0 = boards (total 20), 1 = apps (total 40).
        expect(formatter({ seriesIndex: 0, name: 'Solo', value: 20, marker: 'mk' })).toBe(
            'mkSolo: 20 h (100.0%)'
        );
        expect(formatter({ seriesIndex: 1, name: 'Code', value: 25, marker: 'mk' })).toBe(
            'mkCode: 25 h (62.5%)'
        );
    });

    it('renders no percent noise on an empty dataset', () => {
        const option = getOption(props({ boardData: [], appData: [] }), lightTokens) as any;

        expect(option.series[0].data).toEqual([]);
        expect(option.title[0].subtext).toBe('0.0 h');
        // 0/0 would be NaN; the shared guard reports 0 instead.
        expect(option.tooltip.formatter({ seriesIndex: 0, name: 'x', value: 0 })).toContain(
            '(0.0%)'
        );
    });

    it('keeps all blocks, including very small ones', () => {
        const data = [
            { name: 'Large', value: 90 },
            { name: 'Small A', value: 1 },
            { name: 'Small B', value: 1 },
        ];

        const option = getOption({ ...props(), boardData: data }, lightTokens) as any;
        expect(option.series[0].data).toEqual(data);
        expect(option.series[1].data).toEqual(props().appData);
    });

    it('merges only small application blocks into English Others', () => {
        const apps = [
            { name: 'Large App', value: 90 },
            { name: 'Small App A', value: 1 },
            { name: 'Small App B', value: 1 },
        ];
        const option = getOption({ ...props(), appData: apps }, lightTokens) as any;

        expect(option.series[0].data).toEqual(props().boardData);
        expect(option.series[1].data).toEqual([
            { name: 'Large App', value: 90 },
            { name: APPLICATIONS_OTHER_NAME, value: 2 },
        ]);
    });

    it('prints the merged Others hours without float noise', () => {
        // Regression: the tooltip printed the raw value, so the merged block
        // showed "Others: 0.30000000000000004 h" next to two-decimal blocks.
        const apps = [
            { name: 'Large App', value: 100 },
            { name: 'Small App A', value: 0.1 },
            { name: 'Small App B', value: 0.2 },
        ];
        const option = getOption({ ...props(), appData: apps }, lightTokens) as any;
        const others = option.series[1].data[1];

        expect(
            option.tooltip.formatter({
                seriesIndex: 1,
                name: others.name,
                value: others.value,
                marker: '',
            })
        ).toBe('Others: 0.3 h (0.3%)');
    });

    it('expands the application Others block inside its original node', () => {
        const apps = [
            { name: 'Large App', value: 90 },
            { name: 'Small App A', value: 1 },
            { name: 'Small App B', value: 1 },
        ];
        const option = getOption(
            { ...props(), appData: apps, showAllApplications: true },
            lightTokens
        ) as any;

        expect(option.series[1].data).toEqual([
            {
                name: 'Large App',
                value: 90,
            },
            {
                name: APPLICATIONS_OTHER_NAME,
                value: 2,
                children: [
                    { name: 'Small App A', value: 1 },
                    { name: 'Small App B', value: 1 },
                ],
            },
        ]);
    });

    it('reduces the horizontal bias when one item dominates', () => {
        const balanced = getSquareRatio(
            [
                { name: 'A', value: 50 },
                { name: 'B', value: 50 },
            ],
            400,
            300
        );
        const dominant = getSquareRatio(
            [
                { name: 'A', value: 90 },
                { name: 'B', value: 10 },
            ],
            400,
            300
        );

        expect(balanced).toBeGreaterThan(dominant);
        expect(dominant).toBeGreaterThanOrEqual(1.15);
    });
});

describe('TimeTreemap click wiring', () => {
    beforeEach(() => {
        capturedProps = null;
    });

    it('forwards board block clicks to onBoardClick', () => {
        const onBoardClick = jest.fn();
        render(<TimeTreemap {...props({ onBoardClick })} />);

        act(() => {
            capturedProps.onEvents.click({ seriesIndex: 0, name: 'Board A' });
        });
        expect(onBoardClick).toHaveBeenCalledWith('Board A');
    });

    it('ignores app block clicks: only boards filter the view', () => {
        const onBoardClick = jest.fn();
        render(<TimeTreemap {...props({ onBoardClick })} />);

        act(() => {
            capturedProps.onEvents.click({ seriesIndex: 1, name: 'Code' });
        });
        expect(onBoardClick).not.toHaveBeenCalled();
    });

    it('expands the application Others block without changing top-level values', () => {
        const apps = [
            { name: 'Large App', value: 90 },
            { name: 'Small App A', value: 1 },
            { name: 'Small App B', value: 1 },
        ];
        render(<TimeTreemap {...props({ appData: apps })} />);

        expect(capturedProps.option.series[1].data).toEqual([
            { name: 'Large App', value: 90 },
            { name: APPLICATIONS_OTHER_NAME, value: 2 },
        ]);
        act(() => {
            capturedProps.onEvents.click({
                seriesIndex: 1,
                name: APPLICATIONS_OTHER_NAME,
            });
        });
        expect(capturedProps.option.series[1].data).toEqual([
            { name: 'Large App', value: 90 },
            {
                name: APPLICATIONS_OTHER_NAME,
                value: 2,
                children: [
                    { name: 'Small App A', value: 1 },
                    { name: 'Small App B', value: 1 },
                ],
            },
        ]);
    });

    it('collapses Others when another application block is clicked', () => {
        const apps = [
            { name: 'Large App', value: 90 },
            { name: 'Small App A', value: 1 },
            { name: 'Small App B', value: 1 },
        ];
        render(<TimeTreemap {...props({ appData: apps })} />);

        act(() => {
            capturedProps.onEvents.click({
                seriesIndex: 1,
                name: APPLICATIONS_OTHER_NAME,
            });
        });
        expect(capturedProps.option.series[1].data[1].children).toHaveLength(2);

        act(() => {
            capturedProps.onEvents.click({ seriesIndex: 1, name: 'Large App' });
        });
        expect(capturedProps.option.series[1].data).toEqual([
            { name: 'Large App', value: 90 },
            { name: APPLICATIONS_OTHER_NAME, value: 2 },
        ]);
    });

    it('renders without an onBoardClick handler', () => {
        render(<TimeTreemap {...props()} />);

        expect(() =>
            capturedProps.onEvents.click({ seriesIndex: 0, name: 'Board A' })
        ).not.toThrow();
    });
});
