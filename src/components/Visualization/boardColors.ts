import * as React from 'react';
import {
    DARK_TREEMAP_COLORS,
    LIGHT_TREEMAP_COLORS,
    ThemeTokens,
} from '../../renderer/theme/tokens';
import { useThemeTokens } from '../../renderer/theme/useThemeTokens';

/** The minimum a board has to expose to take part in the board palette. */
export interface BoardColorEntry {
    name: string;
    createdTime?: number;
}

/**
 * Kept structural instead of importing `KanbanBoardState`: this module sits in
 * the shared visualisation library, and the History page, the Timer page and
 * their tests all pass their own board maps.
 */
export type BoardColorSource = {
    readonly [boardId: string]: BoardColorEntry | undefined;
};

export type BoardColorOf = (boardName: string | undefined) => string;

/**
 * One stable color per board name for the whole app.
 *
 * The treemap used to color blocks by their position in the value-sorted list,
 * so a board changed color as soon as it gained or lost hours; the timeline
 * next to it would then disagree with the block above. Both now resolve through
 * this function: boards are ordered by creation time (name breaks the tie, so
 * boards stored without `createdTime` still land in a stable order) and take
 * palette slots in that order. A new board only appends, so colors already on
 * screen never move.
 *
 * Keyed by name rather than id because the aggregated treemap data only carries
 * names (`aggPomodoro.ts` resolves board ids before handing them over). Two
 * boards sharing a name therefore share a color, which is also how they already
 * look in the treemap.
 */
export function createBoardColorOf(
    boards: BoardColorSource | undefined,
    tokens: ThemeTokens
): BoardColorOf {
    const palette =
        tokens.treemapColors ??
        (tokens.base === 'dark' ? DARK_TREEMAP_COLORS : LIGHT_TREEMAP_COLORS);
    const colors = new Map<string, string>();

    if (boards !== undefined) {
        const ordered = Object.values(boards)
            .filter((board): board is BoardColorEntry => board != null)
            .sort(
                (a, b) =>
                    (a.createdTime ?? 0) - (b.createdTime ?? 0) || a.name.localeCompare(b.name)
            );
        for (const board of ordered) {
            if (colors.has(board.name)) {
                continue;
            }
            // `size` instead of the loop index: a duplicated name must not eat a
            // palette slot, or every board after it would shift.
            colors.set(board.name, palette[colors.size % palette.length]);
        }
    }

    // Unassigned sessions and sessions of a deleted board share one neutral
    // fill; the treemap already calls both of them "Unknown board".
    return (boardName) =>
        boardName === undefined
            ? tokens.textTertiary
            : (colors.get(boardName) ?? tokens.textTertiary);
}

/** Theme-aware variant for components that render the color directly. */
export function useBoardColors(boards: BoardColorSource | undefined): BoardColorOf {
    const { tokens } = useThemeTokens();
    return React.useMemo(() => createBoardColorOf(boards, tokens), [boards, tokens]);
}
