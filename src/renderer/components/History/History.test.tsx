import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';

jest.mock('../../workers', () => ({
    workers: {
        dbWorkers: {
            sessionDB: {
                aggHistory: jest.fn(),
                find: jest.fn().mockResolvedValue([]),
            },
        },
        tokenizer: { tokenize: jest.fn().mockResolvedValue([]) },
    },
}));

// The charts draw into canvases / echarts, none of which exist under jsdom.
// TimeTreemap lives under src/components, not src/renderer/components: this
// path used to miss the chart module (when it was a renderer-local chart), and the real
// chart then mounted and blew up as soon as the calendar section became
// visible.
jest.mock('../Visualization/WordCloud', () => ({ WordCloud: () => null }));
/**
 * The per-day editor is a connected component and is stubbed here. `History`
 * itself takes everything through props, but the shared `ProjectPicker` it
 * opens is connected too, so the page needs a store whenever it is rendered.
 */
jest.mock('./SessionDayEditor', () => ({ SessionDayEditor: () => null }));
jest.mock('../../../components/Visualization/TimeTreemap', () => ({
    TimeTreemap: () => null,
}));
// The heat map lays out an SVG grid that is of no use under jsdom, so the
// component is stubbed. `monthList` stays real: the month picker renders from it.
// The stub records its props so the tests can assert what the calendar is told.
let calendarProps: any = null;
jest.mock('../../../components/Visualization/GridCalendar/GridCalendar', () => ({
    ...jest.requireActual('../../../components/Visualization/GridCalendar/GridCalendar'),
    GridCalendar: (props: any) => {
        calendarProps = props;
        return null;
    },
}));

// antd's Select is a portal-heavy widget; the filter behaviour is what these
// tests pin down, not the dropdown. A native select keeps the option order,
// current value, disabled state and change value observable in the DOM.
jest.mock('antd', () => {
    const React = require('react');
    const actual = jest.requireActual('antd');
    const Option = ({ children, value }: any) => React.createElement('option', { value }, children);
    const Select = ({ value, onChange, disabled, className, children }: any) =>
        React.createElement(
            'select',
            {
                value: value === undefined ? '' : String(value),
                disabled,
                className,
                onChange: (event: any) => {
                    const raw = event.target.value;
                    onChange?.(raw === 'all' ? 'all' : /^\d+$/.test(raw) ? Number(raw) : raw);
                },
            },
            children
        );
    Select.Option = Option;
    return { ...actual, Select };
});

import { History } from './History';
import { AggPomodoroInfo } from './op';
import { workers } from '../../workers';
import { formatTimeYMD } from '../Visualization/Timeline';
import { setActiveLanguage } from '../../i18n';
import { todayStart, tomorrowStart } from '../../monitor/day';

const AGG: AggPomodoroInfo = {
    agg: {
        day: { count: 1, hours: 1 },
        week: { count: 2, hours: 2 },
        month: { count: 3, hours: 3 },
    },
    total: { count: 3, usedTime: 3 },
    calendarCount: {},
    timeSpent: { projectData: [{ name: 'Board One', value: 3 }], appData: [] },
    wordWeights: [],
};

const props = (): any => ({
    chosenId: undefined,
    expiringKey: '',
    boards: {},
    chooseRecord: jest.fn(),
    getCardsByBoardId: jest.fn(() => []),
    calendarBaseColor: '#000000',
    setChosenProjectId: jest.fn(),
    setExpiringKey: jest.fn(),
});

const flush = async () => {
    await act(async () => {
        await Promise.resolve();
    });
};

/**
 * `History` itself is store-free, but the shared `ProjectPicker` it opens is
 * connected, so the page needs a store whenever it is rendered.
 */
const makeStore = (boards: any) =>
    createStore((state: any) => state, {
        kanban: { boards: boards ?? {}, lists: {}, cards: {} },
    } as any);

const withStore = (p: any) => (
    <Provider store={makeStore(p.boards)}>
        <History {...p} />
    </Provider>
);

const pageText = (container: HTMLElement) => container.textContent ?? '';

const spinnerCount = (container: HTMLElement) => container.querySelectorAll('.ant-spin').length;

const aggHistory = () => workers.dbWorkers.sessionDB.aggHistory as unknown as jest.Mock;

const renderHistory = async () => {
    const view = render(withStore(props()));
    await flush();
    return view;
};

/** The count on PomodoroDot's accessible name, e.g. "99 Pomodoros". */
const badge = (container: HTMLElement) =>
    within(container)
        .getByRole('img', { name: /Pomodoros/ })
        .getAttribute('aria-label');

// The filter row holds two selects: year, month. The project filter opens
// the shared picker dialog instead of a `Select`.
const pickers = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('select')) as HTMLSelectElement[];
const lastCall = () => aggHistory().mock.calls[aggHistory().mock.calls.length - 1][0];

describe('History (aggregation load lifecycle)', () => {
    let consoleError: jest.SpyInstance;
    beforeEach(() => {
        aggHistory().mockReset();
        // The component logs the failure; the assertions below cover the UI.
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    it('shows a retryable error instead of spinning forever when the query fails', async () => {
        aggHistory().mockRejectedValue(new Error('Timeout 60000 ms after message'));
        const view = render(withStore(props()));
        await flush();

        expect(pageText(view.container)).toContain('Failed to load history data');
        expect(pageText(view.container)).toContain('Timeout 60000 ms');
        // The spinners are what used to stay on screen forever.
        expect(spinnerCount(view.container)).toBe(0);

        const retry = screen.getByRole('button', { name: 'Retry' });
        // Retrying asks again, and a success this time replaces the error.
        aggHistory().mockResolvedValue(AGG);
        fireEvent.click(retry);
        await flush();

        expect(aggHistory()).toHaveBeenCalledTimes(2);
        expect(pageText(view.container)).not.toContain('Failed to load history data');
        view.unmount();
    });

    // Regression: the stat cards swapped Statistic for the generic Loading
    // block while loading, so the card border was taller until the data came.
    it('keeps the stat card titles visible while a load is running', async () => {
        aggHistory().mockReturnValue(new Promise(() => undefined));
        const view = render(withStore(props()));
        await flush();

        // The card border is sized by the Statistic title and content row, so
        // both are present from the first frame; only the value becomes a spin.
        expect(screen.getByText('Pomodoros Today')).toBeTruthy();
        expect(screen.getByText('Pomodoros This Week')).toBeTruthy();
        expect(screen.getByText('Pomodoros This Month')).toBeTruthy();
        view.unmount();
    });

    it('shows each stat card with its hours beside the pomodoro count', async () => {
        // The hours used to live only in the card column's hover tooltip.
        aggHistory().mockResolvedValue(AGG);
        const view = render(withStore(props()));
        await flush();

        expect(pageText(view.container)).toContain('1(1.0h)');
        expect(pageText(view.container)).toContain('2(2.0h)');
        expect(pageText(view.container)).toContain('3(3.0h)');
        view.unmount();
    });

    it('does not re-run the aggregation when the board map is replaced', async () => {
        aggHistory().mockResolvedValue(AGG);
        const initial = props();
        const view = render(withStore(initial));
        await flush();
        expect(aggHistory()).toHaveBeenCalledTimes(1);
        expect(spinnerCount(view.container)).toBe(0);

        // `state.kanban.boards` is a brand new object after the Kanban page
        // fetched its boards. That used to re-run the effect, blank the page
        // back to its Loading state and query the session DB a second time.
        view.rerender(withStore({ ...initial, boards: {} }));
        await flush();

        expect(aggHistory()).toHaveBeenCalledTimes(1);
        expect(spinnerCount(view.container)).toBe(0);
        expect(pageText(view.container)).not.toContain('Failed to load history data');
        view.unmount();
    });
});

describe('History (month filter)', () => {
    // The badge count echoes what the worker was asked for, so the rendered
    // badge tells month-narrowed (1) and whole-year (99) apart. Asserting on the
    // UI matters here: revisiting an already-seen period is served from the
    // aggregation cache, so no new worker call happens and the call log would
    // keep reporting the previous period.
    const WHOLE_YEAR_COUNT = 99;
    const MONTH_COUNT = 1;
    beforeEach(() => {
        aggHistory().mockReset();
        aggHistory().mockImplementation((arg: any) =>
            Promise.resolve({
                ...AGG,
                total: {
                    count: arg.periodRange ? MONTH_COUNT : WHOLE_YEAR_COUNT,
                    usedTime: arg.periodRange ? MONTH_COUNT : WHOLE_YEAR_COUNT,
                },
            })
        );
        calendarProps = null;
        // jsdom reports a zero-width body, which would leave `calendarWidth`
        // under the `> 670` cutoff and keep the heat map from rendering at all.
        Object.defineProperty(document.body, 'clientWidth', {
            value: 1200,
            configurable: true,
        });
    });

    it('opens on the whole chosen year', async () => {
        const { container } = await renderHistory();
        const year = new Date().getFullYear();

        // No month range at all: the badge and the charts cover the year, which
        // is what the view did before the month picker existed.
        expect(lastCall().periodRange).toBeUndefined();
        expect(lastCall().yearQuery.startTime).toEqual({
            $gte: new Date(year, 0, 1).getTime(),
            $lt: new Date(year + 1, 0, 1).getTime(),
        });
        // The Today/Week/Month cards are computed from the recent query, so it
        // must stop at midnight too; otherwise a future-dated row stays "today".
        expect(lastCall().recentQuery.startTime.$lt).toBe(tomorrowStart());
        expect(badge(container)).toBe(`${WHOLE_YEAR_COUNT} Pomodoros`);

        const [yearPicker, monthPicker] = pickers(container);
        expect(Number(yearPicker.value)).toBe(year);
        expect(monthPicker.value).toBe('all');
        // Nothing is singled out on the heat map, which still spans the year.
        expect(calendarProps.till).toBe(new Date(year, 11, 31).getTime());
        expect(calendarProps.shownWeeks).toBeUndefined();
        expect(calendarProps.highlightMonth).toBeUndefined();
    });

    // Regression: the calendar used to be unmounted and replaced by a generic
    // Loading block while a period reloaded, then resize when the data landed.
    it('keeps the calendar mounted at the same width while a period is loading', async () => {
        let resolveAgg: (value: AggPomodoroInfo) => void = () => undefined;
        aggHistory().mockReturnValue(
            new Promise<AggPomodoroInfo>((resolve) => {
                resolveAgg = resolve;
            })
        );
        const view = render(withStore(props()));
        await flush();

        expect(calendarProps).not.toBeNull();
        const loadingWidth = calendarProps.width;
        expect(loadingWidth).toBeGreaterThan(670);

        resolveAgg(AGG);
        await flush();
        expect(calendarProps).not.toBeNull();
        expect(calendarProps.width).toBe(loadingWidth);
        view.unmount();
    });

    it('re-aggregates for the month that gets picked', async () => {
        const { container } = await renderHistory();
        const year = new Date().getFullYear();
        fireEvent.change(pickers(container)[1], { target: { value: '3' } });
        await flush();

        expect(aggHistory()).toHaveBeenCalledTimes(2);
        expect(lastCall().periodRange).toEqual({
            from: new Date(year, 2, 1).getTime(),
            to: new Date(year, 3, 1).getTime(),
        });
        // The calendar is unaffected by the month choice.
        expect(lastCall().yearQuery.startTime).toEqual({
            $gte: new Date(year, 0, 1).getTime(),
            $lt: new Date(year + 1, 0, 1).getTime(),
        });
    });

    it('handles December rolling over into the next year', async () => {
        const { container } = await renderHistory();
        const year = new Date().getFullYear();
        fireEvent.change(pickers(container)[1], { target: { value: '12' } });
        await flush();

        expect(lastCall().periodRange).toEqual({
            from: new Date(year, 11, 1).getTime(),
            to: new Date(year + 1, 0, 1).getTime(),
        });
    });

    it('drops the month filter and greys the picker out under All time', async () => {
        const { container } = await renderHistory();
        fireEvent.change(pickers(container)[0], { target: { value: 'all' } });
        await flush();

        expect(lastCall().periodRange).toBeUndefined();
        expect(lastCall().yearQuery.startTime).toBeUndefined();
        expect(pickers(container)[1].disabled).toBe(true);
        expect(pickers(container)[1].className).toBe('history-month-filter');
        expect(calendarProps.highlightMonth).toBeUndefined();
    });

    it('goes back to the whole year when the month picker is set to All', async () => {
        const { container } = await renderHistory();
        const year = new Date().getFullYear();
        expect(badge(container)).toBe(`${WHOLE_YEAR_COUNT} Pomodoros`);

        fireEvent.change(pickers(container)[1], { target: { value: '4' } });
        await flush();
        expect(lastCall().periodRange).toEqual({
            from: new Date(year, 3, 1).getTime(),
            to: new Date(year, 4, 1).getTime(),
        });
        expect(badge(container)).toBe(`${MONTH_COUNT} Pomodoros`);

        fireEvent.change(pickers(container)[1], { target: { value: 'all' } });
        await flush();

        // The badge and the charts cover the year again, which is what the view
        // did before the month picker existed. This period was already seen, so
        // it comes straight from the cache rather than a fresh query.
        expect(badge(container)).toBe(`${WHOLE_YEAR_COUNT} Pomodoros`);
        expect(aggHistory()).toHaveBeenCalledTimes(2);
        // Nothing is singled out, and the picker stays enabled for a real year.
        expect(pickers(container)[1].disabled).toBe(false);
        expect(pickers(container)[1].value).toBe('all');
        expect(calendarProps.highlightMonth).toBeUndefined();
        expect(calendarProps.till).toBe(new Date(year, 11, 31).getTime());
    });

    it('round-trips All -> month -> All -> month without losing the number', async () => {
        const { container } = await renderHistory();
        const year = new Date().getFullYear();
        const july = {
            from: new Date(year, 6, 1).getTime(),
            to: new Date(year, 7, 1).getTime(),
        };
        const choose = async (value: string) => {
            fireEvent.change(pickers(container)[1], { target: { value } });
            await flush();
        };

        await choose('7');
        expect(lastCall().periodRange).toEqual(july);
        expect(badge(container)).toBe(`${MONTH_COUNT} Pomodoros`);
        await choose('all');
        expect(badge(container)).toBe(`${WHOLE_YEAR_COUNT} Pomodoros`);
        // Guards the `Number('all') === NaN` trap: the picker hands the raw
        // option value back, so a month after `All` has to parse as a number.
        await choose('7');
        expect(lastCall().periodRange).toEqual(july);
        expect(badge(container)).toBe(`${MONTH_COUNT} Pomodoros`);
        expect(calendarProps.highlightMonth).toBe(7);
    });
});

describe('History (project filter)', () => {
    beforeEach(() => {
        aggHistory().mockReset();
        aggHistory().mockResolvedValue(AGG);
    });

    const board = (name: string, createdTime?: number): any => ({
        _id: `id-${name}`,
        name,
        createdTime,
    });

    const boards = {
        'id-Older': board('Older', 1000),
        'id-Newest': board('Newest', 3000),
        'id-Middle': board('Middle', 2000),
        'id-Legacy': board('Legacy'),
    };

    const projectOptions = () =>
        within(screen.getByRole('listbox', { name: 'Choose a project' }))
            .getAllByRole('option')
            .map((option) => option.textContent);

    it('opens the shared picker with projects newest-created first, legacy last', async () => {
        // Boards arrive from the DB in insertion order; the picker re-orders
        // them by creation time. `createdTime` is optional, so a legacy board
        // without one sorts as the oldest -- now the shared ProjectPicker's
        // ordering, which the History filter used to reimplement for its Select.
        const p = props();
        p.boards = boards;
        const view = render(withStore(p));
        await flush();

        fireEvent.click(screen.getByRole('button', { name: 'Set Project Filter' }));

        expect(projectOptions()).toEqual(['Newest', 'Middle', 'Older', 'Legacy']);
        view.unmount();
    });

    it('filters as soon as a project is picked and closes the picker', async () => {
        const p = props();
        p.boards = boards;
        const view = render(withStore(p));
        await flush();

        fireEvent.click(screen.getByRole('button', { name: 'Set Project Filter' }));
        fireEvent.click(screen.getByRole('option', { name: 'Newest' }));

        expect(p.setChosenProjectId).toHaveBeenCalledWith('id-Newest');
        await flush();
        expect(screen.queryByRole('listbox', { name: 'Choose a project' })).toBeNull();
        view.unmount();
    });

    it('closes the picker before the new aggregation resolves', async () => {
        // Regression: the close must not depend on the new aggregation. The
        // pick is applied once the dialog closes (`onClosed`), not awaited
        // here: keep the promise pending forever, so a close that waited for
        // the data would leave the dialog open.
        aggHistory().mockReset();
        aggHistory().mockReturnValue(new Promise(() => undefined));
        const p = props();
        p.boards = boards;
        const Harness = () => {
            const [chosenId, setChosenId] = React.useState<string | undefined>(undefined);
            return (
                <Provider store={makeStore(p.boards)}>
                    <History
                        {...p}
                        chosenId={chosenId}
                        setChosenProjectId={(id?: string) => {
                            p.setChosenProjectId(id);
                            setChosenId(id);
                        }}
                    />
                </Provider>
            );
        };
        const view = render(<Harness />);
        await flush();

        fireEvent.click(screen.getByRole('button', { name: 'Set Project Filter' }));
        fireEvent.click(screen.getByRole('option', { name: 'Newest' }));
        await flush();

        expect(p.setChosenProjectId).toHaveBeenCalledWith('id-Newest');
        expect(screen.queryByRole('listbox', { name: 'Choose a project' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Newest' })).toBeTruthy();
        view.unmount();
    });

    it('shows the chosen project on the trigger and clears the filter via All Projects', async () => {
        const p = props();
        p.chosenId = 'id-Newest';
        p.boards = boards;
        const view = render(withStore(p));
        await flush();

        fireEvent.click(screen.getByRole('button', { name: 'Newest' }));
        fireEvent.click(screen.getByRole('button', { name: 'All Projects' }));

        expect(p.setChosenProjectId).toHaveBeenCalledWith(undefined);
        view.unmount();
    });
});

describe('History (stat card quick filters)', () => {
    const find = () => workers.dbWorkers.sessionDB.find as unknown as jest.Mock;
    const recordOn = (time: number): any => ({
        _id: 'r1',
        startTime: time,
        spentTimeInHour: 0.5,
        apps: {},
    });

    // Read the clock inside each test, not at describe time, so a run that
    // crosses midnight does not compare against the previous day.
    const clock = () => {
        const now = new Date();
        const year = now.getFullYear();
        const dayStart = todayStart(now);
        return {
            now,
            year,
            month: now.getMonth() + 1,
            day: now.getDate(),
            dayStart,
            weekStart: dayStart - now.getDay() * 86400 * 1000,
        };
    };

    beforeEach(() => {
        aggHistory().mockReset();
        // The badge count echoes what the worker was asked for, so the rendered
        // badge tells a narrowed period (1) and the whole year (99) apart.
        aggHistory().mockImplementation((arg: any) =>
            Promise.resolve({
                ...AGG,
                total: {
                    count: arg.periodRange ? 1 : 99,
                    usedTime: arg.periodRange ? 1 : 99,
                },
            })
        );
        find().mockReset();
        find().mockResolvedValue([]);
        calendarProps = null;
        Object.defineProperty(document.body, 'clientWidth', {
            value: 1200,
            configurable: true,
        });
    });

    const statCard = (name: RegExp) => screen.getByRole('button', { name });

    it('filters the charts to this week without touching the year/month pickers', async () => {
        const { now, year, weekStart } = clock();
        const view = await renderHistory();
        const [yearPicker, monthPicker] = pickers(view.container);
        const beforeYear = yearPicker.value;
        const beforeMonth = monthPicker.value;

        fireEvent.click(statCard(/Pomodoros This Week/));
        await flush();

        expect(yearPicker.value).toBe(beforeYear);
        expect(monthPicker.value).toBe(beforeMonth);
        expect(lastCall().periodRange).toEqual({ from: weekStart, to: tomorrowStart(now) });
        // The calendar stays on the year the dropdowns show.
        expect(lastCall().yearQuery.startTime).toEqual({
            $gte: new Date(year, 0, 1).getTime(),
            $lt: new Date(year + 1, 0, 1).getTime(),
        });
        expect(statCard(/Pomodoros This Week/).getAttribute('aria-pressed')).toBe('true');
        expect(badge(view.container)).toBe('1 Pomodoros');

        // Clicking the active week card again returns to the picker range; the
        // keyboard path runs through the same click handler. This period was
        // already seen, so it comes from the cache: the badge tells it apart
        // from the week without another worker call.
        fireEvent.keyDown(statCard(/Pomodoros This Week/), { key: 'Enter' });
        await flush();
        expect(badge(view.container)).toBe('99 Pomodoros');
        expect(statCard(/Pomodoros This Week/).getAttribute('aria-pressed')).toBe('false');
        view.unmount();
    });

    it('shows today as a single-day view and keeps it after the aggregation resolves', async () => {
        const { year, month, dayStart } = clock();
        const recordTime = dayStart + 3600 * 1000;
        find().mockResolvedValue([recordOn(recordTime)]);
        const view = await renderHistory();
        const [yearPicker, monthPicker] = pickers(view.container);

        fireEvent.click(statCard(/Pomodoros Today/));
        await flush();
        await flush();

        expect(Number(yearPicker.value)).toBe(year);
        expect(monthPicker.value).toBe(String(month));
        expect(screen.getByText(formatTimeYMD(recordTime))).toBeTruthy();
        // Regression: the aggregation callback used to clear the selected day,
        // so picking Today fell back to the whole month once the query resolved.
        expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
        expect(statCard(/Pomodoros Today/).getAttribute('aria-pressed')).toBe('true');
        view.unmount();
    });

    it('switches both pickers to this month and its range', async () => {
        const { now, year, month } = clock();
        const view = await renderHistory();
        const [yearPicker, monthPicker] = pickers(view.container);
        fireEvent.change(yearPicker, { target: { value: String(year - 1) } });
        await flush();

        fireEvent.click(statCard(/Pomodoros This Month/));
        await flush();

        expect(Number(yearPicker.value)).toBe(year);
        expect(monthPicker.value).toBe(String(month));
        expect(lastCall().periodRange).toEqual({
            from: new Date(year, now.getMonth(), 1).getTime(),
            to: new Date(year, now.getMonth() + 1, 1).getTime(),
        });
        expect(statCard(/Pomodoros This Month/).getAttribute('aria-pressed')).toBe('true');
        view.unmount();
    });

    it('keeps a calendar day picked while the week shortcut is on', async () => {
        const { year, month, day, dayStart } = clock();
        const recordTime = dayStart + 3600 * 1000;
        find().mockResolvedValue([recordOn(recordTime)]);
        const view = await renderHistory();
        fireEvent.click(statCard(/Pomodoros This Week/));
        await flush();

        await act(async () => {
            calendarProps.clickDate(year, month, day);
        });
        await flush();
        await flush();

        // Picking a day leaves the week shortcut; its aggregation resolving must
        // not clear the day that was just picked.
        expect(statCard(/Pomodoros This Week/).getAttribute('aria-pressed')).toBe('false');
        expect(screen.getByText(formatTimeYMD(recordTime))).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
        view.unmount();
    });

    it('keeps the pickers and project filter while this week is on', async () => {
        const { now, weekStart } = clock();
        const p = props();
        p.chosenId = 'board-1';
        const view = render(withStore(p));
        await flush();
        const [yearPicker, monthPicker] = pickers(view.container);
        fireEvent.change(yearPicker, { target: { value: 'all' } });
        await flush();

        fireEvent.click(statCard(/Pomodoros This Week/));
        await flush();

        expect(yearPicker.value).toBe('all');
        expect(monthPicker.value).toBe('all');
        expect(monthPicker.disabled).toBe(true);
        expect(lastCall().yearQuery).toEqual({ boardId: 'board-1' });
        expect(lastCall().recentQuery).toBeUndefined();
        expect(lastCall().periodRange).toEqual({ from: weekStart, to: tomorrowStart(now) });
        expect(badge(view.container)).toBe('1 Pomodoros');
        view.unmount();
    });
});

describe('History (initial calendar width)', () => {
    beforeEach(() => {
        aggHistory().mockReset();
        aggHistory().mockResolvedValue(AGG);
        calendarProps = null;
    });

    // Regression: the first render used the raw window width minus padding,
    // skipping `widthFor`; the calendar then transitioned its cells down from
    // that larger width when the measured column landed, a visible shrink on
    // open. jsdom reports a zero-width container, so the layout-effect
    // measurement cannot hide a wrong initial value here. The uncapped case is
    // what a fix that only clamps the wide-window value would miss.
    it.each([
        ['the capped wide window', 1200, 1000],
        ['an uncapped window', 1000, 900],
        ['the minimum column width', 700, 676],
    ])('starts at the measured chart width for %s', async (_label, windowWidth, expected) => {
        Object.defineProperty(document.body, 'clientWidth', {
            value: windowWidth,
            configurable: true,
        });
        const view = await renderHistory();

        expect(calendarProps.width).toBe(expected);
        view.unmount();
    });
});

describe('History (localized labels)', () => {
    beforeEach(() => {
        aggHistory().mockReset();
        aggHistory().mockResolvedValue({ ...AGG, total: { count: 0, usedTime: 0 } });
        calendarProps = null;
        Object.defineProperty(document.body, 'clientWidth', {
            value: 1200,
            configurable: true,
        });
    });

    // Regression: the All time option and the empty-period message used to be
    // hardcoded English, so the Chinese UI showed them untranslated.
    it('renders the year option and the empty-period message in Chinese', async () => {
        setActiveLanguage('zh');
        const view = await renderHistory();

        expect(screen.getByText('全部时间')).toBeTruthy();
        expect(pageText(view.container)).toContain('该时间段没有番茄');
        view.unmount();
    });
});
