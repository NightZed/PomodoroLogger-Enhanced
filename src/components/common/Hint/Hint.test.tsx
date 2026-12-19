import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HINT_STATIC_DELAY_MS, Hint } from './Hint';
import { announceWindowInactive } from '../useWindowInactive';

/**
 * The two kinds differ only in when the overlay opens: a static label is a
 * sentence about a control and waits out the dwell, a live label carries data
 * that changes and must be readable on the first frame.
 */
describe('Hint', () => {
    afterEach(cleanup);

    const renderHint = (props: { label?: string; kind?: 'static' | 'live' }) => {
        render(
            <Hint {...props}>
                <button>gear</button>
            </Hint>
        );
        return screen.getByRole('button');
    };

    it('opens a live label in the event that enters the trigger', () => {
        const button = renderHint({ kind: 'live', label: '21:00 · 84%' });

        fireEvent.mouseEnter(button);

        expect(screen.getByText('21:00 · 84%')).toBeTruthy();
    });

    it('waits out the dwell before opening a static label', () => {
        jest.useFakeTimers();
        try {
            const button = renderHint({ label: 'Open settings' });

            fireEvent.mouseEnter(button);
            expect(screen.queryByText('Open settings')).toBeNull();

            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS);
            });

            expect(screen.getByText('Open settings')).toBeTruthy();
        } finally {
            jest.useRealTimers();
        }
    });

    // Regression: a static label's timer outlived the pointer leaving, so a
    // quick sweep opened the previous element's hint over whatever the pointer
    // had already moved on to. Leaving now clears the pending open.
    it('drops a pending static hint when the pointer leaves early', () => {
        jest.useFakeTimers();
        try {
            const button = renderHint({ label: 'Open settings' });

            fireEvent.mouseEnter(button);
            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS - 1);
            });
            fireEvent.mouseLeave(button);
            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS);
            });

            expect(screen.queryByText('Open settings')).toBeNull();
        } finally {
            jest.useRealTimers();
        }
    });

    // Regression: clicking minimize or close hides the window while the pointer
    // is still over the caption button, so no mouseleave arrives. The pending
    // dwell timer opened the hint inside the hidden window, and it stayed
    // visible after restoring until the pointer re-entered the window.
    it('drops a pending static hint when the window loses focus', () => {
        jest.useFakeTimers();
        try {
            const button = renderHint({ label: 'Minimize' });

            fireEvent.mouseEnter(button);
            act(() => {
                window.dispatchEvent(new Event('blur'));
            });
            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS);
            });

            expect(screen.queryByText('Minimize')).toBeNull();
        } finally {
            jest.useRealTimers();
        }
    });

    // Regression: same hide-without-mouseleave accident: an already open hint
    // must not survive a restore with the pointer outside the window.
    it('closes an open hint when the window loses focus', () => {
        const button = renderHint({ kind: 'live', label: '21:00 · 84%' });

        fireEvent.mouseEnter(button);
        expect(screen.getByText('21:00 · 84%')).toBeTruthy();

        act(() => {
            window.dispatchEvent(new Event('blur'));
        });

        expect(screen.queryByRole('tooltip', { name: '21:00 · 84%' })).toBeNull();
    });

    // Regression: same hide-without-mouseleave accident when the window is
    // hidden/minimized and the document reports hidden.
    it('closes an open hint when the document becomes hidden', () => {
        const button = renderHint({ kind: 'live', label: '21:00 · 84%' });
        fireEvent.mouseEnter(button);
        expect(screen.getByText('21:00 · 84%')).toBeTruthy();

        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => 'hidden',
        });
        try {
            act(() => {
                document.dispatchEvent(new Event('visibilitychange'));
            });

            expect(screen.queryByRole('tooltip', { name: '21:00 · 84%' })).toBeNull();
        } finally {
            delete (document as { visibilityState?: unknown }).visibilityState;
        }
    });

    // Regression: restoring the window does not dispatch a fresh mouseenter
    // for the trigger the pointer was already over when the window went away
    // (Chromium still has it as the hover target), so the hint only came back
    // after the pointer left and re-entered.
    it('reopens a live hint from a mousemove after the window was inactive', () => {
        const button = renderHint({ kind: 'live', label: '21:00 · 84%' });

        fireEvent.mouseEnter(button);
        act(() => {
            window.dispatchEvent(new Event('blur'));
        });
        expect(screen.queryByRole('tooltip', { name: '21:00 · 84%' })).toBeNull();

        fireEvent.mouseMove(button);

        expect(screen.getByText('21:00 · 84%')).toBeTruthy();
    });

    // Regression: same restore-without-mouseenter accident for a static hint:
    // the dwell has to restart from the mousemove.
    it('restarts the dwell from a mousemove after the window was inactive', () => {
        jest.useFakeTimers();
        try {
            const button = renderHint({ label: 'Minimize' });

            fireEvent.mouseEnter(button);
            act(() => {
                window.dispatchEvent(new Event('blur'));
            });

            fireEvent.mouseMove(button);
            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS - 1);
            });
            expect(screen.queryByText('Minimize')).toBeNull();

            act(() => {
                jest.advanceTimersByTime(1);
            });
            expect(screen.getByText('Minimize')).toBeTruthy();
        } finally {
            jest.useRealTimers();
        }
    });

    // Regression: clicking minimize or close hides the window before `blur`
    // lands, so the frame the system keeps for the next restore still carried
    // the open hint and it flashed back on restore.
    it('closes an open hint when the window is about to hide', () => {
        const button = renderHint({ kind: 'live', label: 'Close' });

        fireEvent.mouseEnter(button);
        expect(screen.getByText('Close')).toBeTruthy();

        act(() => {
            announceWindowInactive();
        });

        expect(screen.queryByRole('tooltip', { name: 'Close' })).toBeNull();
    });

    it('leaves the child alone when the label is empty', () => {
        const button = renderHint({ label: '   ' });

        fireEvent.mouseEnter(button);

        expect(screen.queryByRole('tooltip')).toBeNull();
        expect(screen.getByRole('button')).toBeTruthy();
    });
});
