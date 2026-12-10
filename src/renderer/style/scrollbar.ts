/**
 * `&` before every pseudo-element is required: styled-components v5 (stylis 3)
 * silently prepended it to nested selectors starting with `:`, v6 (stylis 4)
 * does not. Without it `::-webkit-scrollbar` compiles to a *descendant*
 * selector (`.card ::-webkit-scrollbar`) and stops styling the scroll container
 * itself.
 */
import { TITLE_BAR_HEIGHT } from '../components/AppTitleBar/tokens';

export const thinScrollBar = `
    &::-webkit-scrollbar {
        width: 4px;
        height: 4px;
        background-color: transparent;
    }
    &::-webkit-scrollbar-track {
        width: 4px;
        background-color: transparent;
    }
    &::-webkit-scrollbar-thumb {
        width: 4px;
        background-color: var(--pl-scrollbar-thumb);
        border-radius: 4px;
    }
`;

export const fatScrollBar = `
    &::-webkit-scrollbar {
        width: 8px;
        height: 8px;
        background-color: var(--pl-bg-sunken);
    }
    &::-webkit-scrollbar-thumb {
        border-radius: 8px;
        background-color: var(--pl-scrollbar-thumb);
    }
    &::-webkit-scrollbar-track {
        border-radius: 8px;
        background-color: var(--pl-scrollbar-track);
    }
`;

/**
 * The page-level scrollbar, shared by the pages whose content is a fixed-width
 * centre column (timer, history, settings), so they all look and move alike.
 *
 * Three parts work together:
 *
 * - `scrollbar-gutter: stable` reserves the scrollbar's own width (4px) even
 *   while the content does not overflow, so the layout is identical with and
 *   without the bar and nothing shifts when it appears.
 * - `both-edges` reserves the same 4px on the left. A one-sided gutter would
 *   move the centre of a centred column left by half the bar width; with both
 *   edges the centre stays exactly where it was.
 * - The transparent 4px borders put the bar 4px away from the window edge. They
 *   belong on the container rather than the thumb: the scrollbar is painted
 *   between the border and the padding box, so a container border is the only
 *   thing that moves the whole bar inward (insetting the thumb would just make
 *   a thinner bar flush with the edge).
 *
 * The border and the gutter cost the container 8px on each side. A page using
 * this must take those 8px out of its horizontal padding instead of letting the
 * column narrow -- see the padding values in Timer, History and Setting. The
 * kanban page is deliberately not one of them: its board view never scrolls the
 * page surface and its overview is a left-aligned fluid grid, so it uses
 * `thinScrollBar` and keeps its geometry.
 *
 * The track stays transparent so the reserved strips read as the page surface
 * (the window is transparent and Application paints the page background behind
 * it), not as grey rails.
 */
export const pageScrollBar = `
    scrollbar-gutter: stable both-edges;
    border-left: 4px solid transparent;
    border-right: 4px solid transparent;
    ${thinScrollBar}
`;

export const tabMaxHeight = `
    max-height: calc(100vh - ${TITLE_BAR_HEIGHT}px);
`;
