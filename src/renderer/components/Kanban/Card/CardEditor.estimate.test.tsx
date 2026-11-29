/**
 * The estimate is typed in hours, minutes or pomodoros. The field holds
 * minutes; switching the unit only changes what is shown, and whatever is
 * saved still lands in `spentTimeInHour.estimated` as hours.
 */
import * as React from 'react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { rootReducer } from '../../../reducers';
import { POPUP_CONTAINER_ID } from '../../popupLayer';
import { actions } from '../action';
import { CardInDetail } from './CardEditor';
import { rememberEstimateUnit } from './estimatedTime';

const CARD = {
    _id: 'card-1',
    title: 'T',
    content: 'C',
    createdTime: 1600000000000,
    sessionIds: [],
    // Half an hour: not a whole number of pomodoros, which is exactly the case
    // the unit switch must not rewrite.
    spentTimeInHour: { estimated: 0.5, actual: 0 },
};

const preloadedState = {
    kanban: {
        boards: {
            'board-1': { _id: 'board-1', lists: ['list-1'], doneList: 'done-list' },
        },
        lists: { 'list-1': { _id: 'list-1', cards: ['card-1'] } },
        cards: { 'card-1': CARD },
        kanban: {
            isSearching: false,
            sortedBy: 'recent',
            sortDirection: 'asc',
            editCard: { isEditing: false, listId: '' },
        },
    },
};

describe('CardEditor estimate unit', () => {
    let store: any;

    beforeEach(() => {
        rememberEstimateUnit('pomodoro');
        const popupLayer = document.createElement('div');
        popupLayer.id = POPUP_CONTAINER_ID;
        document.body.appendChild(popupLayer);

        // The auto-sizing textarea reports NaN heights in jsdom; antd logs it.
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        store = createStore(rootReducer, preloadedState as any, applyMiddleware(thunk));
        render(
            <Provider store={store}>
                <CardInDetail />
            </Provider>
        );
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        (console.error as jest.Mock).mockRestore();
        (console.warn as jest.Mock).mockRestore();
    });

    const open = async () => {
        await act(async () => {
            store.dispatch(actions.setEditCard(true, 'list-1', 'card-1') as any);
        });
        return (await screen.findByLabelText('Estimated Time (pomodoros)')) as HTMLInputElement;
    };

    const storedEstimate = () => store.getState().kanban.cards['card-1'].spentTimeInHour.estimated;

    it('opens in pomodoros and converts what is shown on every switch', async () => {
        const input = await open();
        expect(input.value).toBe('1.2');

        fireEvent.click(screen.getByRole('button', { name: /switch to minutes/i }));
        expect((screen.getByLabelText('Estimated Time (minutes)') as HTMLInputElement).value).toBe(
            '30'
        );

        fireEvent.click(screen.getByRole('button', { name: /switch to hours/i }));
        expect((screen.getByLabelText('Estimated Time (hours)') as HTMLInputElement).value).toBe(
            '0.5'
        );
    });

    it('leaves the stored estimate alone when the unit is only switched', async () => {
        // A switch that snapped the value into whole pomodoros would save 25
        // minutes here instead of the half hour the card already had.
        await open();

        fireEvent.click(screen.getByRole('button', { name: /switch to minutes/i }));
        fireEvent.click(screen.getByRole('button', { name: /switch to hours/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(storedEstimate()).toBe(0.5));
    });

    it('saves a number typed in pomodoros as hours', async () => {
        const input = await open();

        fireEvent.change(input, { target: { value: '2' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(storedEstimate()).toBeCloseTo(50 / 60, 10));
    });

    it('does not rewrite what is still being typed', async () => {
        // Regression: 加了 formatter 之后 rc-input-number 每次受控更新都会重写
        // 输入框，输入 "1.0" 的中间就被压成 "1"（做这个单位切换时实测）。
        const input = await open();

        fireEvent.click(screen.getByRole('button', { name: /switch to minutes/i }));
        fireEvent.click(screen.getByRole('button', { name: /switch to hours/i }));

        // A real keystroke: rc only treats the field as being typed in between
        // keydown and keyup, so `fireEvent.change` alone is not enough here.
        fireEvent.keyDown(input, { key: '1' });
        fireEvent.change(input, { target: { value: '1.0' } });

        // The field trims trailing zeros when it formats a value; a "1.0" the
        // user is still typing must survive, or the caret jumps mid-number.
        expect(input.value).toBe('1.0');
        fireEvent.keyUp(input, { key: '0' });
    });
});
