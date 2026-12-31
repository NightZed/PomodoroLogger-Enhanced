import * as React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { CardPicker } from './CardPicker';
import type { Card, KanbanBoard, List } from './type';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';

const list = (id: string, title: string, cards: string[]): List => ({ _id: id, title, cards });

const card = (id: string, title?: string): Card => ({
    _id: id,
    title: title ?? id,
    content: '',
    sessionIds: [],
    spentTimeInHour: { estimated: 0, actual: 0 },
});

const board: KanbanBoard = {
    _id: 'b1',
    name: 'Board',
    description: '',
    lists: ['l1', 'l2', 'l3'],
    focusedList: 'l1',
    doneList: 'l2',
    relatedSessions: [],
    spentHours: 0,
};

const makeStore = (over: { lists?: any; cards?: any } = {}) =>
    createStore((state: any) => state, {
        kanban: {
            boards: { b1: board },
            lists: {
                // `l3` exists in the board but holds no cards, so it must
                // not become an empty column.
                l1: list('l1', 'Todo', ['c1', 'c2']),
                l2: list('l2', 'Done', ['c3']),
                l3: list('l3', 'Empty', []),
                ...over.lists,
            },
            cards: {
                c1: card('c1', 'First'),
                c2: card('c2', ''),
                c3: card('c3', 'Third'),
                ...over.cards,
            },
        },
    } as any);

const renderPicker = (
    over: { boardId?: string; lists?: any; cards?: any; value?: string } = {}
) => {
    const onPick = jest.fn();
    render(
        <Provider store={makeStore(over)}>
            <CardPicker
                open
                boardId={over.boardId ?? 'b1'}
                value={over.value}
                onPick={onPick}
                onClose={jest.fn()}
            />
        </Provider>
    );
    return onPick;
};

describe('CardPicker', () => {
    it('renders one column per non-empty list and picks a card', () => {
        const onPick = renderPicker();

        expect(screen.getByText('Todo')).toBeTruthy();
        expect(screen.getByText('Done')).toBeTruthy();
        expect(screen.queryByText('Empty')).toBeNull();

        fireEvent.click(screen.getByRole('option', { name: 'First' }));
        expect(onPick).toHaveBeenCalledWith('c1');
    });

    it('falls back to a placeholder for an untitled card', () => {
        const onPick = renderPicker();
        // `c2` has an empty title; the row still has to be clickable and
        // readable.
        const blank = screen.getByRole('option', { name: /Untitled|无标题/ });

        fireEvent.click(blank);
        expect(onPick).toHaveBeenCalledWith('c2');
    });

    it('picks "no card" from the footer', () => {
        const onPick = renderPicker();
        fireEvent.click(screen.getByRole('button', { name: /No card|不挂卡/ }));
        expect(onPick).toHaveBeenCalledWith(undefined);
    });

    it('shows the empty state when the board has no card', () => {
        const onPick = renderPicker({
            lists: {
                l1: list('l1', 'Todo', []),
                l2: list('l2', 'Done', []),
                l3: list('l3', 'Empty', []),
            },
        });

        expect(screen.getByText(/no cards|还没有卡片/i)).toBeTruthy();
        expect(onPick).not.toHaveBeenCalled();
    });
});

describe('CardPicker card marks', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it('shows the icon and style on unselected options, including untitled cards', () => {
        renderPicker({
            cards: {
                c1: {
                    ...card('c1', 'Marked'),
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'tint',
                },
                c2: {
                    ...card('c2', ''),
                    icon: 'code',
                    colorStyle: 'stripe',
                },
                c3: card('c3', 'Plain'),
            },
        });

        const marked = screen.getByRole('option', { name: 'Marked' }) as HTMLElement;
        const plain = screen.getByRole('option', { name: 'Plain' }) as HTMLElement;
        const icon = within(marked).getByRole('img', { hidden: true });
        expect(getComputedStyle(marked).backgroundColor).not.toBe(
            getComputedStyle(plain).backgroundColor
        );
        expect(
            contrastRatio(getComputedStyle(marked).backgroundColor, lightTokens.bgElevated)
        ).toBeGreaterThan(1.1);
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        expect(within(plain).queryByRole('img', { hidden: true })).toBeNull();

        const untitled = screen.getByRole('option', { name: /Untitled|无标题/ });
        const untitledIcon = within(untitled).getByRole('img', { hidden: true });
        const untitledText = within(untitled).getByText(/Untitled|无标题/);
        expect(
            untitledIcon.compareDocumentPosition(untitledText) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(getComputedStyle(untitled).boxShadow).not.toBe(getComputedStyle(plain).boxShadow);
    });

    // Regression: a tinted card must keep the selected accent background while
    // its icon is adapted to that surface.
    it('keeps the selected accent background and adapts the icon to it', () => {
        renderPicker({
            value: 'c1',
            cards: {
                c1: {
                    ...card('c1', 'Marked'),
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'tint',
                },
            },
        });

        const selected = screen.getByRole('option', { name: 'Marked' }) as HTMLElement;
        const icon = within(selected).getByRole('img', { hidden: true });
        const selectedBackground = getComputedStyle(selected).backgroundColor;
        expect(selected.getAttribute('aria-selected')).toBe('true');
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.accent)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.accent)).toBeLessThanOrEqual(7);

        cleanup();
        renderPicker({
            cards: {
                c1: {
                    ...card('c1', 'Marked'),
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'tint',
                },
            },
        });
        const unselected = screen.getByRole('option', { name: 'Marked' }) as HTMLElement;
        expect(selectedBackground).not.toBe(getComputedStyle(unselected).backgroundColor);
    });

    it('does not paint a saved stripe over the selected accent background', () => {
        renderPicker({
            value: 'c1',
            cards: {
                c1: { ...card('c1', 'Selected'), colorStyle: 'stripe' },
                c2: { ...card('c2', 'Other'), colorStyle: 'stripe' },
            },
        });

        const selected = screen.getByRole('option', { name: 'Selected' });
        const other = screen.getByRole('option', { name: 'Other' });
        expect(getComputedStyle(selected).boxShadow).not.toBe(getComputedStyle(other).boxShadow);
    });

    it('ignores unknown icons and invalid colour or style', () => {
        renderPicker({
            cards: {
                c1: {
                    ...card('c1', 'Broken'),
                    icon: 'nope',
                    color: 'oops',
                    colorStyle: 'glow' as any,
                },
                c2: card('c2', 'Plain'),
            },
        });

        const option = screen.getByRole('option', { name: 'Broken' }) as HTMLElement;
        const plain = screen.getByRole('option', { name: 'Plain' }) as HTMLElement;
        expect(within(option).queryByRole('img', { hidden: true })).toBeNull();
        expect(getComputedStyle(option).backgroundColor).toBe(
            getComputedStyle(plain).backgroundColor
        );
        expect(getComputedStyle(option).boxShadow).toBe(getComputedStyle(plain).boxShadow);
    });
});
