import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
