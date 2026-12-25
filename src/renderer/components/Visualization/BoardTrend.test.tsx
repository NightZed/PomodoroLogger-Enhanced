import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { IdTrend, invalidateTrendCache, BoardTrend, TREND_SPAN_IN_DAYS } from './BoardTrend';
import { tomorrowStart } from '../../monitor/day';
import { DBs, loadDBs, runInTransaction } from '../../../main/db';

const sessionDB = () =>
    DBs.sessionDB as typeof DBs.sessionDB & {
        clearSync: () => void;
    };

const clearSessions = () => {
    runInTransaction(() => {
        sessionDB().clearSync();
    });
};

const addSession = (id: string, startTime: number, boardId = 'b1') =>
    sessionDB().insert([{ _id: id, startTime, spentTimeInHour: 0.5, boardId }]);

/** The rendered line of the sparkline; the only user-visible output of a trend. */
const svgD = (container: HTMLElement): string | null =>
    container.querySelector('svg path')?.getAttribute('d') ?? null;

beforeAll(() => loadDBs(['sessionDB']));
beforeEach(() => {
    invalidateTrendCache();
    clearSessions();
});
afterAll(() => {
    invalidateTrendCache();
    clearSessions();
});

describe('BoardTrend sparkline', () => {
    it('renders a responsive SVG path with the gradient stops', () => {
        const view = render(<BoardTrend data={[1, 4, 2]} width={120} height={30} />);
        const svg = view.container.querySelector('svg');
        expect(svg).not.toBeNull();
        expect(svg?.getAttribute('viewBox')).toBe('0 0 120 30');
        expect(svg?.getAttribute('width')).toBe('120');
        expect(svg?.getAttribute('height')).toBe('30');
        expect(svg?.querySelector('path')?.getAttribute('d')).toContain('M ');
        expect(svg?.querySelectorAll('linearGradient stop')).toHaveLength(3);
        view.unmount();
    });

    it('uses the parent width when no width is supplied', () => {
        const view = render(<BoardTrend data={[1, 2]} />);
        expect(view.container.querySelector('svg')?.getAttribute('width')).toBe('100%');
        view.unmount();
    });

    it('renders nothing for empty data and keeps the hover label for non-empty data', () => {
        const empty = render(<BoardTrend data={[]} hoverEffect={true} />);
        expect(empty.container.querySelector('svg')).toBeNull();
        expect(empty.container.textContent).not.toContain('TREND');
        empty.unmount();

        const hover = render(<BoardTrend data={[1, 2, 3]} hoverEffect={true} />);
        expect(hover.container.textContent).toContain('TREND');
        expect(hover.container.querySelector('svg')).not.toBeNull();
        hover.unmount();
    });

    it('counts only sessions from the trend window ending today', async () => {
        const now = Date.now();
        const day = 24 * 3600 * 1000;

        // Baseline: a single session in the window, on its own board.
        await addSession('in-window', now - 60_000, 'baseline');
        const baseline = render(<IdTrend boardId="baseline" />);
        const baselinePlaceholder = svgD(baseline.container);
        await waitFor(() => expect(svgD(baseline.container)).not.toBe(baselinePlaceholder));
        const expected = svgD(baseline.container);
        baseline.unmount();

        // Same session plus one too old and one future-dated; neither may
        // change the rendered trend.
        await addSession('too-old', now - (TREND_SPAN_IN_DAYS + 1) * day);
        await addSession('future', tomorrowStart(new Date(now)) + day);
        await addSession('in-window-b1', now - 60_000);
        const view = render(<IdTrend boardId="b1" />);
        const placeholder = svgD(view.container);
        await waitFor(() => expect(svgD(view.container)).not.toBe(placeholder));

        expect(svgD(view.container)).toBe(expected);
        view.unmount();
    });

    it('reuses the cached trend when the chart remounts (grid <-> table)', async () => {
        await addSession('p1', Date.now() - 60_000);
        const first = render(<IdTrend boardId="b1" sessionCount={1} />);
        const placeholder = svgD(first.container);
        await waitFor(() => expect(svgD(first.container)).not.toBe(placeholder));
        const filled = svgD(first.container);
        first.unmount();

        // Clear the source so only the in-memory cache can still produce the line.
        clearSessions();
        const second = render(<IdTrend boardId="b1" sessionCount={1} />);
        expect(svgD(second.container)).toBe(filled);
        second.unmount();
    });

    it('shows the fetched trend on two concurrent mounts', async () => {
        await addSession('p1', Date.now() - 60_000);
        const first = render(<IdTrend boardId="b1" sessionCount={1} />);
        const second = render(<IdTrend boardId="b1" sessionCount={1} />);
        const placeholder = svgD(first.container);

        await waitFor(() => {
            expect(svgD(first.container)).not.toBe(placeholder);
            expect(svgD(second.container)).not.toBe(placeholder);
        });
        expect(svgD(first.container)).toBe(svgD(second.container));

        first.unmount();
        second.unmount();
    });

    it('refreshes the trend when the board records another session', async () => {
        const start = Date.now() - 60_000;
        await addSession('p1', start);
        const view = render(<IdTrend boardId="b1" sessionCount={1} />);
        const placeholder = svgD(view.container);
        await waitFor(() => expect(svgD(view.container)).not.toBe(placeholder));
        const oneSession = svgD(view.container);

        await addSession('p2', start - 24 * 3600 * 1000);
        view.rerender(<IdTrend boardId="b1" sessionCount={2} />);
        await waitFor(() => expect(svgD(view.container)).not.toBe(oneSession));
        view.unmount();
    });

    it("does not reuse yesterday's buckets after midnight", async () => {
        // Keep the real timers: waitFor needs them, while Date is faked to move
        // the local day forward.
        jest.useFakeTimers({
            doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        });
        try {
            const oct30 = new Date(2026, 9, 30, 12, 0, 0).getTime();
            jest.setSystemTime(oct30);
            await addSession('p1', oct30 - 3600 * 1000);

            const first = render(<IdTrend boardId="b1" sessionCount={1} />);
            const placeholder = svgD(first.container);
            await waitFor(() => expect(svgD(first.container)).not.toBe(placeholder));
            const madeYesterday = svgD(first.container);
            first.unmount();

            // Same board count, next local day: the 30-day buckets shift, so
            // the cached array must not be reused.
            jest.setSystemTime(new Date(2026, 9, 31, 12, 0, 0));
            const second = render(<IdTrend boardId="b1" sessionCount={1} />);
            const secondPlaceholder = svgD(second.container);
            await waitFor(() => expect(svgD(second.container)).not.toBe(secondPlaceholder));
            expect(svgD(second.container)).not.toBe(madeYesterday);
            second.unmount();
        } finally {
            jest.useRealTimers();
        }
    });
});
