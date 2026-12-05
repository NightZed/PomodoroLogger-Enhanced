import * as React from 'react';
import { act, render } from '@testing-library/react';
import { usePagedSessions } from './usePagedSessions';
import type { PagedSessionsOptions, PagedSessionsState } from './usePagedSessions';

interface Row {
    _id: string;
}

const page = (ids: string[], total = ids.length) => ({
    total,
    sessions: ids.map((_id) => ({ _id })),
});

let latest: PagedSessionsState<Row>;

const Probe = (props: PagedSessionsOptions<Row>) => {
    latest = usePagedSessions(props);
    return <span>{latest.rows.map((row) => row._id).join(',')}</span>;
};

const options = (over: Partial<PagedSessionsOptions<Row>> = {}): PagedSessionsOptions<Row> => ({
    listKey: 'k1',
    pageSize: 2,
    fetchPage: jest.fn().mockResolvedValue(page(['a', 'b'], 3)),
    ...over,
});

it('appends the next page without dropping the first', async () => {
    const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['a', 'b'], 3))
        .mockResolvedValueOnce(page(['c'], 3));

    const view = render(<Probe {...options({ fetchPage })} />);
    expect(await view.findByText('a,b')).toBeTruthy();
    expect(latest.hasMore).toBe(true);

    await act(async () => {
        await latest.loadMore();
    });

    expect(view.getByText('a,b,c')).toBeTruthy();
    expect(latest.hasMore).toBe(false);
    expect(fetchPage).toHaveBeenLastCalledWith('k1', 2, 2);
});

// Regression: a failed "load more" once blanked the whole unassigned list,
// which also threw away the draft built from those rows. A later page has
// nothing to replace, so it must keep what is on screen.
it('keeps the loaded rows when a later page fails', async () => {
    const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['a', 'b'], 3))
        .mockRejectedValueOnce(new Error('boom'));

    const view = render(<Probe {...options({ fetchPage })} />);
    expect(await view.findByText('a,b')).toBeTruthy();

    await act(async () => {
        await latest.loadMore();
    });

    expect(view.getByText('a,b')).toBeTruthy();
    expect(latest.failed).toBe(false);
    expect(latest.loadingMore).toBe(false);
});

it('hides the previous list as soon as the key changes', async () => {
    const fetchPage = jest.fn().mockResolvedValue(page(['a', 'b']));
    const view = render(<Probe {...options({ fetchPage })} />);
    expect(await view.findByText('a,b')).toBeTruthy();

    view.rerender(<Probe {...options({ listKey: 'k2', fetchPage })} />);

    // The gate is read during render, so the old key's rows cannot survive a
    // frame; the read for the new key fills them in afterwards.
    expect(view.container.textContent).toBe('');
    expect(latest.loading).toBe(true);

    // Let the new key's page land inside act, so the test ends on its result.
    await act(async () => undefined);
    expect(view.container.textContent).toBe('a,b');
});

it('clears and stops reading when it is disabled', async () => {
    const fetchPage = jest.fn().mockResolvedValue(page(['a', 'b']));
    const view = render(<Probe {...options({ fetchPage })} />);
    expect(await view.findByText('a,b')).toBeTruthy();

    view.rerender(<Probe {...options({ fetchPage, enabled: false })} />);

    expect(view.container.textContent).toBe('');
    expect(latest.loading).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
});

// A page requested while the first one is still in flight would carry offset 0
// and replace the refresh that is already on its way.
it('ignores "load more" until a page has landed', async () => {
    const fetchPage = jest.fn().mockReturnValue(new Promise(() => undefined));

    render(<Probe {...options({ fetchPage })} />);
    await act(async () => {
        await latest.loadMore();
    });

    expect(fetchPage).toHaveBeenCalledTimes(1);
});

// A revision refresh keeps the rows on screen, so the list still looks ready;
// appending then would carry an offset from the list being replaced.
it('does not append while a revision refresh is in flight', async () => {
    const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['a', 'b'], 3))
        .mockReturnValue(new Promise(() => undefined));

    const view = render(<Probe {...options({ fetchPage })} />);
    expect(await view.findByText('a,b')).toBeTruthy();

    view.rerender(<Probe {...options({ fetchPage, revision: 1 })} />);
    await act(async () => {
        await latest.loadMore();
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
});
