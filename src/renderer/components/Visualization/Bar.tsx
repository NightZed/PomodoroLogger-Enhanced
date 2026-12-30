import * as React from 'react';
import { connect } from 'react-redux';
import { RootState } from '../../reducers';
import { Bar } from '../../../components/Visualization/Bar';
import { adaptBoardColor, isManualBoardColor } from '../../../components/Visualization/boardColors';
import { useThemeTokens } from '../../theme/useThemeTokens';
import type { List } from '../Kanban/type';

interface ListCountBarProps {
    boardId: string;
    width?: number | string;
    height?: number | string;
}

interface ListCountBarStateProps {
    values: number[];
    names: string[];
    /** Raw hand-picked colour from the board; missing means the red default. */
    manualColor?: string;
}

// `mapStateToProps` has to build arrays, so the default shallow comparison
// always saw new references and re-rendered every brief card's chart on each
// store notification (even a dispatch that has nothing to do with the board).
// Compare the chart data itself instead.
const sameChartData = (a: ListCountBarStateProps, b: ListCountBarStateProps) =>
    a.manualColor === b.manualColor &&
    a.values.length === b.values.length &&
    a.names.length === b.names.length &&
    a.values.every((value, index) => value === b.values[index]) &&
    a.names.every((name, index) => name === b.names[index]);

type ListsCountBarInnerProps = ListCountBarProps & ListCountBarStateProps;

const ListsCountBarInner = ({
    values,
    names,
    manualColor,
    width,
    height,
}: ListsCountBarInnerProps) => {
    const { tokens } = useThemeTokens();
    // Without a hand-picked colour the chart keeps its old red bars; a valid
    // hand-picked colour paints the whole bar with the same effective colour
    // the board mark uses for the active theme.
    const color = isManualBoardColor(manualColor)
        ? adaptBoardColor(manualColor, tokens)
        : undefined;
    return (
        <Bar
            values={values}
            names={names}
            width={width}
            height={height}
            colors={color === undefined ? undefined : names.map(() => color)}
        />
    );
};

export const ListsCountBar = connect(
    (state: RootState, props: ListCountBarProps): ListCountBarStateProps => {
        // The board can be deleted while this chart is still mounted (e.g. from
        // the board editor on the overview page); fall back to an empty chart
        // instead of crashing on the missing board.
        const board = state.kanban.boards[props.boardId];
        if (board === undefined) {
            return { values: [], names: [] };
        }
        // A list can be missing too, while the store is between two updates of
        // the kanban tree. Reading `.cards` off it used to throw inside
        // `mapStateToProps`, which took the whole crash screen route.
        const lists: List[] = [];
        for (const _id of board.lists) {
            const list = state.kanban.lists[_id];
            if (list !== undefined) {
                lists.push(list);
            }
        }
        return {
            values: lists.map((v) => v.cards.length),
            names: lists.map((v) => v.title),
            manualColor: board.color,
        };
    },
    null,
    null,
    { areStatePropsEqual: sameChartData }
)(ListsCountBarInner);
