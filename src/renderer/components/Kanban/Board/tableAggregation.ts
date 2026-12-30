import type { KanbanBoardState } from './action';
import type { CardsState } from '../Card/action';
import type { BoardColorStyle, Card, ListsState } from '../type';
import { cardPercentageError } from './accuracy';

export interface AggBoardInfo {
    _id: string;
    name: string;
    estimatedLeftTimeSum: number;
    actualTimeSum: number;
    pomodoroCount: number;
    meanPercentageError?: number;
    icon?: string;
    color?: string;
    colorStyle?: BoardColorStyle;
}

/**
 * PURE: the table's rows. It must never write to the Redux card objects -- the
 * old implementation set `card.isDone` here while rendering.
 */
export const aggregateBoardRows = (
    boards: KanbanBoardState,
    listsById: ListsState,
    cardsById: CardsState
): AggBoardInfo[] =>
    Object.values(boards).map((board) => {
        const { name, lists, relatedSessions, spentHours, _id, icon, color, colorStyle } = board;
        const cards: { card: Card; isDone: boolean }[] = [];
        for (const listId of lists) {
            const list = listsById[listId];
            if (!list) {
                continue;
            }

            const isDone = listId === board.doneList;
            for (const cardId of list.cards) {
                const card = cardsById[cardId];
                if (!card) {
                    continue;
                }

                // Keep the flag on this temporary row instead of on the store
                // object. See the comment above.
                cards.push({ card, isDone });
            }
        }

        const [estimatedLeftTimeSum, errorSum, n] = cards.reduce(
            (l: number[], { card, isDone }) => {
                const err = cardPercentageError(card, isDone) ?? 0;
                const { actual, estimated } = card.spentTimeInHour;

                return [
                    l[0] + (isDone ? 0 : Math.max(0, estimated - actual)),
                    l[1] + err,
                    l[2] + (isDone ? 1 : 0),
                ];
            },
            [0, 0, 0]
        );

        return {
            _id,
            name,
            estimatedLeftTimeSum,
            // Session-level, like the grid card: an unassigned pomodoro counts
            // toward the board even though no card carries its hours.
            actualTimeSum: spentHours ?? 0,
            meanPercentageError: n ? errorSum / n : undefined,
            pomodoroCount: (relatedSessions ?? []).length,
            ...(icon !== undefined ? { icon } : {}),
            ...(color !== undefined ? { color } : {}),
            ...(colorStyle !== undefined ? { colorStyle } : {}),
        };
    });
