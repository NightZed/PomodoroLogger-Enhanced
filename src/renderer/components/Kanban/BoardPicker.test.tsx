import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { BoardPicker } from './BoardPicker';
import type { KanbanBoard } from './type';
import { lightTokens } from '../../theme/tokens';
import { contrastRatio } from '../../../../test/colorContrast';

const board = (over: Partial<KanbanBoard> & { _id: string }): KanbanBoard =>
    ({
        name: over._id,
        description: '',
        lists: [],
        focusedList: '',
        doneList: '',
        relatedSessions: [],
        spentHours: 0,
        ...over,
    }) as KanbanBoard;

const makeStore = (boards: KanbanBoard[]) =>
    createStore((state: any) => state, {
        kanban: {
            boards: Object.fromEntries(boards.map((row) => [row._id, row])),
            lists: {},
            cards: {},
        },
    } as any);

const renderPicker = (
    boards: KanbanBoard[],
    over: Partial<React.ComponentProps<typeof BoardPicker>> = {}
) => {
    const onPick = jest.fn();
    const onClose = jest.fn();
    render(
        <Provider store={makeStore(boards)}>
            <BoardPicker open onPick={onPick} onClose={onClose} {...over} />
        </Provider>
    );
    return { onPick, onClose };
};

/** The options in render order; the dialog's own buttons have no `option` role. */
const options = () => screen.queryAllByRole('option').map((node) => node.textContent ?? '');

describe('BoardPicker', () => {
    it('lists boards newest first by default', () => {
        renderPicker([
            board({ _id: 'old', name: 'Old', createdTime: 100 }),
            board({ _id: 'new', name: 'New', createdTime: 300 }),
            board({ _id: 'mid', name: 'Mid', createdTime: 200 }),
        ]);

        expect(options()).toEqual(['New', 'Mid', 'Old']);
    });

    it('filters by name, ignoring case, and reports an empty result', () => {
        renderPicker([
            board({ _id: 'a', name: 'Alpha', createdTime: 2 }),
            board({ _id: 'b', name: 'Beta', createdTime: 1 }),
        ]);

        fireEvent.change(screen.getByPlaceholderText(/Search boards|搜索看板/), {
            target: { value: 'ALP' },
        });
        expect(options()).toEqual(['Alpha']);

        fireEvent.change(screen.getByPlaceholderText(/Search boards|搜索看板/), {
            target: { value: 'nothing' },
        });
        expect(options()).toEqual([]);
        expect(screen.getByText(/No matching boards|没有匹配的看板/)).toBeTruthy();
    });

    it('marks hidden boards but still lets them be picked', () => {
        const { onPick } = renderPicker([board({ _id: 'h', name: 'Archived', hidden: true })]);

        expect(screen.getByText(/^(Hidden|已隐藏)$/)).toBeTruthy();
        fireEvent.click(screen.getByRole('option', { name: /Archived/ }));
        expect(onPick).toHaveBeenCalledWith('h');
    });

    it('does not offer "no board" by default', () => {
        renderPicker([board({ _id: 'a', name: 'Alpha' })]);

        expect(screen.queryByRole('button', { name: /No board|无看板/ })).toBeNull();
    });

    it('picks no board from the footer button when allowed', () => {
        const { onPick } = renderPicker([board({ _id: 'a', name: 'Alpha' })], {
            allowNone: true,
        });

        fireEvent.click(screen.getByRole('button', { name: /No board|无看板/ }));
        expect(onPick).toHaveBeenCalledWith(undefined);
    });

    it('lets the caller rename that button, e.g. for a filter meaning "all boards"', () => {
        const { onPick } = renderPicker([board({ _id: 'a', name: 'Alpha' })], {
            allowNone: true,
            noneLabel: 'All Boards',
        });

        expect(screen.queryByRole('button', { name: /No board|无看板/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'All Boards' }));
        expect(onPick).toHaveBeenCalledWith(undefined);
    });

    it('tells the caller once the close transition ends', () => {
        const onClosed = jest.fn();
        const store = makeStore([board({ _id: 'a', name: 'Alpha' })]);
        const { rerender } = render(
            <Provider store={store}>
                <BoardPicker open onPick={jest.fn()} onClose={jest.fn()} onClosed={onClosed} />
            </Provider>
        );
        expect(onClosed).not.toHaveBeenCalled();

        rerender(
            <Provider store={store}>
                <BoardPicker
                    open={false}
                    onPick={jest.fn()}
                    onClose={jest.fn()}
                    onClosed={onClosed}
                />
            </Provider>
        );

        expect(onClosed).toHaveBeenCalledTimes(1);
    });
});

describe('BoardPicker board marks', () => {
    it('shows each board icon and applies its style to the option', () => {
        renderPicker([
            board({
                _id: 'marked',
                name: 'Marked',
                createdTime: 1,
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'tint',
            }),
            board({ _id: 'plain', name: 'Plain', createdTime: 2 }),
        ]);

        const marked = screen.getByRole('option', { name: /Marked/ }) as HTMLElement;
        const plain = screen.getByRole('option', { name: /Plain/ }) as HTMLElement;
        const icon = within(marked).getByRole('img', { hidden: true });
        expect(getComputedStyle(marked).backgroundColor).not.toBe('');
        expect(getComputedStyle(marked).backgroundColor).not.toBe(
            getComputedStyle(plain).backgroundColor
        );
        // On the unselected bgElevated surface the bright yellow is brought
        // into the 3:1-7:1 band.
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);

        expect(within(plain).queryByRole('img', { hidden: true })).toBeNull();
        expect(plain.style.backgroundColor).toBe('');
    });

    // Regression: a tinted board must keep the selected accent background.
    it('keeps the selected accent background for a tinted board', () => {
        renderPicker(
            [
                board({
                    _id: 'marked',
                    name: 'Marked',
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'tint',
                }),
            ],
            { value: 'marked' }
        );

        const selected = screen.getByRole('option', { name: /Marked/ }) as HTMLElement;
        const icon = within(selected).getByRole('img', { hidden: true });
        expect(selected.style.backgroundColor).toBe('');
        // The selected option sits on the accent surface, where the same yellow
        // is already inside the 3:1-7:1 band.
        const shown = getComputedStyle(icon).color;
        expect(contrastRatio(shown, lightTokens.accent)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(shown, lightTokens.accent)).toBeLessThanOrEqual(7);
        expect(selected.getAttribute('aria-selected')).toBe('true');
    });
});
