import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { feedback } from './index';
import { FeedbackContextBridge } from './Feedback';

const Harness: React.FC = () => (
    <AntdApp>
        <FeedbackContextBridge />
    </AntdApp>
);

describe('feedback.busy', () => {
    it('shows a warning dialog with a status line and no controls', () => {
        render(<Harness />);
        let close: (() => void) | undefined;
        act(() => {
            close = feedback.busy({ title: 'Exporting data…', description: 'Please wait.' });
        });

        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getAllByText('Exporting data…').length).toBeGreaterThan(0);
        expect(within(dialog).getByRole('status').textContent).toBe('Please wait.');
        expect(within(dialog).queryByRole('button')).toBeNull();

        act(() => close?.());
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('ignores Esc and mask clicks', () => {
        render(<Harness />);
        let close: (() => void) | undefined;
        act(() => {
            close = feedback.busy({ title: 'Exporting data…' });
        });

        const dialog = screen.getByRole('dialog');
        fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
        const wrap = dialog.parentElement as HTMLElement;
        fireEvent.mouseDown(wrap);
        fireEvent.click(wrap);

        expect(screen.getByRole('dialog')).toBeTruthy();

        act(() => close?.());
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('replaces an open overlay instead of stacking a second one', () => {
        render(<Harness />);
        let first: (() => void) | undefined;
        let second: (() => void) | undefined;
        act(() => {
            first = feedback.busy({ title: 'First' });
        });
        act(() => {
            second = feedback.busy({ title: 'Second' });
        });

        expect(screen.getAllByRole('dialog')).toHaveLength(1);
        expect(screen.queryAllByText('First')).toHaveLength(0);
        expect(screen.getAllByText('Second').length).toBeGreaterThan(0);

        // The closer of a replaced overlay must not close the newer one.
        act(() => first?.());
        expect(screen.getAllByText('Second').length).toBeGreaterThan(0);

        act(() => second?.());
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

describe('feedback.confirm with pendingText', () => {
    it('swaps the confirm label to the pending text and locks both buttons and the mask until onOk settles', async () => {
        render(<Harness />);
        let settle: () => void = () => {};
        const onOk = jest.fn(
            () =>
                new Promise<void>((resolve) => {
                    settle = resolve;
                })
        );
        act(() => {
            feedback.confirm({
                title: 'Apply these fixes?',
                okText: 'Apply',
                pendingText: 'Applying…',
                cancelText: 'Cancel',
                onOk,
            });
        });

        const dialog = screen.getByRole('dialog');
        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
        });

        expect(onOk).toHaveBeenCalledTimes(1);
        const pendingOk = within(dialog).getByRole('button', {
            name: 'Applying…',
        }) as HTMLButtonElement;
        expect(pendingOk.disabled).toBe(true);
        const cancel = within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);

        // Nothing dismisses the dialog or restarts the work while it runs.
        fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
        const wrap = dialog.parentElement as HTMLElement;
        fireEvent.mouseDown(wrap);
        fireEvent.click(wrap);
        fireEvent.click(pendingOk);
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(onOk).toHaveBeenCalledTimes(1);

        await act(async () => {
            settle();
        });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('still distinguishes cancelling and mask clicks before the work starts', async () => {
        render(<Harness />);
        const onCancel = jest.fn();
        act(() => {
            feedback.confirm({
                title: 'Apply these fixes?',
                okText: 'Apply',
                pendingText: 'Applying…',
                cancelText: 'Cancel',
                onOk: jest.fn(),
                onCancel,
            });
        });

        const dialog = screen.getByRole('dialog');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

        onCancel.mockClear();
        act(() => {
            feedback.confirm({
                title: 'Apply these fixes?',
                okText: 'Apply',
                pendingText: 'Applying…',
                onOk: jest.fn(),
                onCancel,
            });
        });
        // The same mask click this test uses to prove the lock must dismiss an
        // idle dialog, otherwise "mask stays closed while pending" proves nothing.
        const wrap = screen.getByRole('dialog').parentElement as HTMLElement;
        fireEvent.mouseDown(wrap);
        fireEvent.click(wrap);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("keeps the confirmation open until onOk settles when pendingText isn't given", async () => {
        render(<Harness />);
        let settle: () => void = () => {};
        const onOk = jest.fn(
            () =>
                new Promise<void>((resolve) => {
                    settle = resolve;
                })
        );
        act(() => {
            feedback.confirm({ title: 'Apply these fixes?', okText: 'Apply', onOk });
        });

        const dialog = screen.getByRole('dialog');
        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
        });
        expect(screen.getByRole('dialog')).toBeTruthy();

        await act(async () => {
            settle();
        });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
});
