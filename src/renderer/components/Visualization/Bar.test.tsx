import * as React from 'react';
import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { rootReducer } from '../../reducers';
import { ListsCountBar } from './Bar';
import { applyKanbanSnapshot } from '../Kanban/snapshot';
import { applyTheme } from '../../theme/applyTheme';
import { darkTokens, lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';
import type { KanbanBoard, List } from '../Kanban/type';

const board: KanbanBoard = {
    _id: 'b1',
    name: 'Board',
    description: '',
    lists: ['l1', 'gone'],
    focusedList: 'l1',
    doneList: '',
    relatedSessions: [],
    spentHours: 0,
};

const list: List = { _id: 'l1', title: 'Todo', cards: ['c1', 'c2'] };

const mount = (color?: string) => {
    const store = createStore(rootReducer, applyMiddleware(thunk));
    const markedBoard = color === undefined ? board : { ...board, color };
    store.dispatch(
        applyKanbanSnapshot({ boards: { b1: markedBoard }, lists: { l1: list }, cards: {} })
    );
    return render(
        <Provider store={store}>
            <ListsCountBar boardId="b1" height={26} />
        </Provider>
    );
};

describe('ListsCountBar', () => {
    it('charts the lists the store still has', () => {
        mount();

        // The column label is the list name; the bar height carries the count.
        expect(screen.getByText('Todo')).toBeTruthy();
    });

    it('keeps the red bars when the board has no hand-picked colour', () => {
        const { container } = mount();

        expect(fills(container)).toContain('#e53935');
    });

    const fills = (container: HTMLElement) =>
        Array.from(container.querySelectorAll('rect'))
            .map((rect) => rect.getAttribute('fill'))
            .filter((fill): fill is string => fill !== null && fill !== 'transparent');

    it('paints the whole bar with an effective colour once a colour is picked', () => {
        const { container } = mount('#f2d600');
        const colors = fills(container);

        expect(colors.length).toBeGreaterThan(0);
        expect(colors).not.toContain('#e53935');
        expect(new Set(colors).size).toBe(1);
        const [color] = colors;
        expect(contrastRatio(color, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(color, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
    });

    it('falls back to red for an invalid colour', () => {
        const { container } = mount('not-a-colour');
        expect(fills(container)).toContain('#e53935');
    });

    it('adapts the picked colour to the active theme', () => {
        const { container } = mount('#f2d600');
        const lightColor = fills(container)[0];
        try {
            act(() => {
                applyTheme(darkTokens, 'dark');
            });
            const darkColor = fills(container)[0];
            expect(darkColor).not.toBe(lightColor);
            expect(contrastRatio(darkColor, darkTokens.bgElevated)).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(darkColor, darkTokens.bgElevated)).toBeLessThanOrEqual(7);
        } finally {
            act(() => {
                applyTheme(lightTokens, 'light');
            });
        }
    });

    // Regression: "delete all data" emptied `lists` before `boards`, so this
    // chart read `.cards` off a missing list and replaced the window with the
    // crash screen.
    it('skips a list the store does not have instead of crashing', () => {
        // Reading `.cards` off the missing list used to throw inside
        // `mapStateToProps`, which replaced the whole window with the crash
        // screen. That happened after "delete all data": the lists were
        // emptied before the boards were.
        expect(() => mount()).not.toThrow();
    });
});
