import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AppHoursCalibrationDialog } from './AppHoursCalibrationDialog';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { dialogTitled } from '../SessionEditor/SessionEditor.testSupport';
import type { SessionHourEntry, SessionHoursReport } from '../../../shared/sessionHours';

const entry = (
    sessionId: string,
    startTime: number,
    sessionHours: number,
    appHours: number,
    deltaSeconds: number
): SessionHourEntry => ({ sessionId, startTime, sessionHours, appHours, deltaSeconds });

const report: SessionHoursReport = {
    over: {
        total: 1,
        totalDeltaSeconds: 360,
        preview: [entry('s1', 1000, 1, 1.1, 360)],
    },
    under: { total: 0, totalDeltaSeconds: 0, preview: [] },
    missing: { total: 0, totalDeltaSeconds: 0, preview: [] },
};

const scanSessionHours = jest.fn();
const recalibrateSessionHours = jest.fn();
const onClose = jest.fn();
const onRepaired = jest.fn();

const Harness = () => (
    <AntdApp>
        <FeedbackContextBridge />
        <AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />
    </AntdApp>
);

const flushScan = async () => {
    await act(async () => {
        await Promise.resolve();
    });
};

beforeEach(() => {
    onClose.mockClear();
    onRepaired.mockClear();
    scanSessionHours.mockReset();
    recalibrateSessionHours.mockReset();
    scanSessionHours.mockResolvedValue(report);
    (window as any).api = { scanSessionHours, recalibrateSessionHours };
});

describe('AppHoursCalibrationDialog confirmation', () => {
    it('keeps the apply button unchanged and shows a static progress label only on the confirmation while calibrating', async () => {
        let settle: (value: { repaired: number; skipped: number }) => void = () => {};
        recalibrateSessionHours.mockReturnValue(
            new Promise((resolve) => {
                settle = resolve;
            })
        );
        render(<Harness />);
        await flushScan();
        await screen.findByText(/^\(pomodoro id: s1\)/);

        fireEvent.click(screen.getByRole('button', { name: 'Calibrate' }));
        const confirmation = dialogTitled('Calibrate these pomodoros?');
        await act(async () => {
            fireEvent.click(within(confirmation).getByRole('button', { name: 'Calibrate' }));
        });

        const mainDialog = dialogTitled('Calibrate App Hours');
        const mainButton = within(mainDialog).getByRole('button', {
            name: 'Calibrate',
        }) as HTMLButtonElement;
        expect(within(mainDialog).queryByRole('button', { name: 'Calibrating…' })).toBeNull();
        expect(mainButton.disabled).toBe(false);
        const confirmButton = within(confirmation).getByRole('button', {
            name: 'Calibrating…',
        }) as HTMLButtonElement;
        expect(confirmButton.disabled).toBe(true);
        const cancel = within(confirmation).getByRole('button', {
            name: 'Cancel',
        }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);

        await act(async () => {
            settle({ repaired: 1, skipped: 0 });
        });

        await waitFor(() =>
            expect(screen.queryByRole('dialog', { name: 'Calibrate these pomodoros?' })).toBeNull()
        );
        expect(onRepaired).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
        const restored = within(dialogTitled('Calibrate App Hours')).getByRole('button', {
            name: 'Calibrate',
        }) as HTMLButtonElement;
        expect(restored.disabled).toBe(false);
        expect(await screen.findByText(/Calibrated 1 pomodoro/)).toBeTruthy();
    });

    it('closes the confirmation and restores Calibrate when calibration fails', async () => {
        recalibrateSessionHours.mockRejectedValue(new Error('write failed'));
        render(<Harness />);
        await flushScan();
        await screen.findByText(/^\(pomodoro id: s1\)/);

        fireEvent.click(screen.getByRole('button', { name: 'Calibrate' }));
        const confirmation = dialogTitled('Calibrate these pomodoros?');
        await act(async () => {
            fireEvent.click(within(confirmation).getByRole('button', { name: 'Calibrate' }));
        });

        await waitFor(() =>
            expect(screen.queryByRole('dialog', { name: 'Calibrate these pomodoros?' })).toBeNull()
        );
        expect(
            (await screen.findAllByText('Could Not Calibrate App Hours')).length
        ).toBeGreaterThan(0);
        expect(screen.getAllByText(/write failed/).length).toBeGreaterThan(0);
        const restored = within(dialogTitled('Calibrate App Hours')).getByRole('button', {
            name: 'Calibrate',
        }) as HTMLButtonElement;
        expect(restored.disabled).toBe(false);
        expect(onClose).not.toHaveBeenCalled();
        expect(onRepaired).not.toHaveBeenCalled();
    });
});
