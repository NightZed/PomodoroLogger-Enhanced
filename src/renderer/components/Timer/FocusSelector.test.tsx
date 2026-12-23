import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { FocusSelector } from './FocusSelector';
import { actions } from './action';

const boards = {
    oldest: { _id: 'oldest', name: 'Oldest Board', createdTime: 1 },
    legacy: { _id: 'legacy', name: 'Legacy Board' },
    newest: { _id: 'newest', name: 'Newest Board', createdTime: 30 },
    middle: { _id: 'middle', name: 'Middle Board', createdTime: 10 },
    hidden: { _id: 'hidden', name: 'Hidden Board', createdTime: 40, hidden: true },
};

const renderSelector = (boardId?: string, width?: number) => {
    const store = createStore((state: any) => state, {
        timer: { boardId },
        kanban: { boards },
    });
    const dispatch = jest.spyOn(store, 'dispatch');
    const view = render(
        <Provider store={store}>
            <FocusSelector width={width} />
        </Provider>
    );
    return { ...view, dispatch };
};

const openOptions = (container: HTMLElement) => {
    const selector = container.querySelector('.ant-select');
    expect(selector).not.toBeNull();
    fireEvent.mouseDown(selector!);
    return Array.from(document.body.querySelectorAll('.ant-select-item-option')).map((option) =>
        option.textContent?.trim()
    );
};

describe('Timer FocusSelector', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        jest.restoreAllMocks();
    });

    it('lists boards newest first and legacy boards last', () => {
        const { container } = renderSelector();

        expect(openOptions(container)).toEqual([
            'Newest Board',
            'Middle Board',
            'Oldest Board',
            'Legacy Board',
            'No board',
        ]);
    });

    it('omits hidden boards even though they are the newest', () => {
        const { container } = renderSelector();

        const names = openOptions(container);
        expect(names).not.toContain('Hidden Board');
        expect(names).toEqual([
            'Newest Board',
            'Middle Board',
            'Oldest Board',
            'Legacy Board',
            'No board',
        ]);
    });

    it('does not show a hidden board as the current selection', () => {
        const { container } = renderSelector('hidden');

        // The stored board id must not leak into the control just because the
        // board is no longer offered (antd prints the raw value otherwise).
        expect(container.textContent).not.toContain('Hidden');
        expect(container.textContent).not.toContain('hidden');
    });

    it('selects a board', () => {
        const { container, dispatch } = renderSelector();

        openOptions(container);
        fireEvent.click(
            Array.from(document.body.querySelectorAll('.ant-select-item-option')).find(
                (option) => option.textContent?.trim() === 'Middle Board'
            )!
        );

        expect(dispatch).toHaveBeenCalledWith(actions.setBoardId('middle'));
    });

    it('clears the selection through the empty option', () => {
        const { container, dispatch } = renderSelector('middle');

        openOptions(container);
        fireEvent.click(
            Array.from(document.body.querySelectorAll('.ant-select-item-option')).find(
                (option) => option.textContent?.trim() === 'No board'
            )!
        );

        expect(dispatch).toHaveBeenCalledWith(actions.setBoardId(undefined));
    });

    it('shows the current selection and supports a fixed width', () => {
        const { container } = renderSelector('middle', 200);

        expect(container.textContent).toContain('Middle Board');
        const select = container.querySelector('.ant-select') as HTMLElement;
        expect(select.style.width).toBe('200px');
    });
});
