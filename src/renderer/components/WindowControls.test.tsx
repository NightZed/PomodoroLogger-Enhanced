import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import WindowControls from './WindowControls';
import { subscribeWindowHideIntent } from './windowHideIntent';
import { HINT_STATIC_DELAY_MS } from '../../components/common/Hint/Hint';

const buttons = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('button')) as HTMLButtonElement[];

describe('WindowControls (frameless caption buttons)', () => {
    let frames: FrameRequestCallback[];
    let previousApi: unknown;

    beforeEach(() => {
        frames = [];
        previousApi = (window as any).api;
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            frames.push(callback);
            return frames.length;
        });
    });

    afterEach(() => {
        (window as any).api = previousApi;
        (window.requestAnimationFrame as jest.Mock).mockRestore();
    });

    /** Runs whatever was queued for the coming frame. */
    const flushFrame = () => {
        const queued = frames;
        frames = [];
        queued.forEach((callback) => callback(0));
    };

    it('renders minimize / maximize / close', () => {
        (window as any).api = { windowAction: jest.fn() };

        const { container } = render(<WindowControls />);
        const rendered = buttons(container);
        expect(rendered).toHaveLength(3);
        expect(rendered.map((b) => b.getAttribute('aria-label'))).toEqual([
            'Minimize',
            'Maximize',
            'Close',
        ]);
    });

    it('hands the window over immediately when minimizing or maximizing', () => {
        const windowAction = jest.fn();
        (window as any).api = { windowAction };
        const listener = jest.fn();
        const unsubscribe = subscribeWindowHideIntent(listener);

        try {
            const { container } = render(<WindowControls />);
            const [minimize, maximize] = buttons(container);

            fireEvent.click(minimize);
            expect(listener).not.toHaveBeenCalled();
            expect(windowAction).toHaveBeenCalledWith('minimize');

            fireEvent.click(maximize);
            expect(windowAction).toHaveBeenLastCalledWith('maximize');
        } finally {
            unsubscribe();
        }
    });

    it('lets the page drop its content one frame before closing', () => {
        // Regression: the window keeps its last painted frame and shows it again
        // for a moment when restored, so a panel closed only after the tray
        // event had landed flashed back on every restore.
        const windowAction = jest.fn();
        (window as any).api = { windowAction };
        const listener = jest.fn();
        const unsubscribe = subscribeWindowHideIntent(listener);

        try {
            const { container } = render(<WindowControls />);
            const [, , close] = buttons(container);

            fireEvent.click(close);
            // The page is told first...
            expect(listener).toHaveBeenCalledTimes(1);
            expect(windowAction).not.toHaveBeenCalled();

            // ...gets a frame to actually paint the result...
            flushFrame();
            expect(windowAction).not.toHaveBeenCalled();

            // ...and only then is the window closed.
            flushFrame();
            expect(windowAction).toHaveBeenCalledWith('close');
        } finally {
            unsubscribe();
        }
    });

    // Regression: hiding the window while the pointer is over a caption button
    // never dispatches mouseleave, so CSS :hover left the button highlighted
    // after the window was restored with the pointer outside.
    it('clears the hover highlight when the window loses focus', () => {
        (window as any).api = { windowAction: jest.fn() };

        const { container } = render(<WindowControls />);
        const [, , close] = buttons(container);
        const idle = getComputedStyle(close).backgroundColor;

        fireEvent.mouseEnter(close);
        expect(getComputedStyle(close).backgroundColor).not.toBe(idle);

        act(() => {
            window.dispatchEvent(new Event('blur'));
        });

        expect(getComputedStyle(close).backgroundColor).toBe(idle);
    });

    // Regression: restoring the window does not send a fresh mouseenter for
    // the caption button the pointer was already over (Chromium still has it
    // as the hover target), so the highlight stayed cleared until the pointer
    // left and came back.
    it('restores the hover highlight from a mousemove after the window was inactive', () => {
        (window as any).api = { windowAction: jest.fn() };

        const { container } = render(<WindowControls />);
        const [, , close] = buttons(container);
        const idle = getComputedStyle(close).backgroundColor;

        fireEvent.mouseEnter(close);
        act(() => {
            window.dispatchEvent(new Event('blur'));
        });
        expect(getComputedStyle(close).backgroundColor).toBe(idle);

        fireEvent.mouseMove(close);

        expect(getComputedStyle(close).backgroundColor).not.toBe(idle);
    });

    // Regression: the hint only closed after the window had already hidden, so
    // the frame the system kept for the restore still showed it and it flashed
    // back on restore.
    it('drops an open hint before closing', () => {
        jest.useFakeTimers();
        try {
            (window as any).api = { windowAction: jest.fn() };
            const { container } = render(<WindowControls />);
            const [, , close] = buttons(container);

            fireEvent.mouseEnter(close);
            act(() => {
                jest.advanceTimersByTime(HINT_STATIC_DELAY_MS);
            });
            expect(screen.getByText('Close')).toBeTruthy();

            fireEvent.click(close);

            expect(screen.queryByRole('tooltip', { name: 'Close' })).toBeNull();
        } finally {
            jest.useRealTimers();
        }
    });

    it('drops the hover highlight before minimizing', () => {
        const windowAction = jest.fn();
        (window as any).api = { windowAction };

        const { container } = render(<WindowControls />);
        const [minimize] = buttons(container);
        const idle = getComputedStyle(minimize).backgroundColor;

        fireEvent.mouseEnter(minimize);
        expect(getComputedStyle(minimize).backgroundColor).not.toBe(idle);

        fireEvent.click(minimize);
        expect(getComputedStyle(minimize).backgroundColor).toBe(idle);
    });

    it('drops the hover highlight before closing', () => {
        const windowAction = jest.fn();
        (window as any).api = { windowAction };

        const { container } = render(<WindowControls />);
        const [, , close] = buttons(container);
        const idle = getComputedStyle(close).backgroundColor;

        fireEvent.mouseEnter(close);
        expect(getComputedStyle(close).backgroundColor).not.toBe(idle);

        fireEvent.click(close);
        expect(getComputedStyle(close).backgroundColor).toBe(idle);
    });

    it('offers to restore the window while it is maximized', () => {
        // The state is reported by the main process (the renderer cannot read it:
        // a maximized transparent window is emulated by resizing), and antd 3
        // draws the restore glyph with `switcher`, where `border` is maximize.
        const windowAction = jest.fn();
        (window as any).api = { windowAction };

        const { container } = render(<WindowControls maximized />);
        const rendered = buttons(container);
        expect(rendered.map((b) => b.getAttribute('aria-label'))).toEqual([
            'Minimize',
            'Restore Down',
            'Close',
        ]);

        // The button keeps toggling the same window action: the window is
        // maximized, so the main process unmaximizes it.
        fireEvent.click(rendered[1]);
        expect(windowAction).toHaveBeenCalledWith('maximize');
    });
});
