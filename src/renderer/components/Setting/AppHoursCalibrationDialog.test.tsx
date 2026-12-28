import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { AppHoursCalibrationDialog } from './AppHoursCalibrationDialog';
import type { SessionHourEntry, SessionHoursReport } from '../../../shared/sessionHours';

const mockToast = jest.fn();
const mockAlert = jest.fn();
const mockConfirm = jest.fn();
jest.mock('../feedback', () => ({
    feedback: {
        toast: (...args: any[]) => mockToast(...args),
        alert: (...args: any[]) => mockAlert(...args),
        confirm: (...args: any[]) => mockConfirm(...args),
        notice: jest.fn(),
    },
}));

const entry = (
    sessionId: string,
    startTime: number,
    sessionHours: number,
    appHours: number,
    deltaSeconds: number
): SessionHourEntry => ({ sessionId, startTime, sessionHours, appHours, deltaSeconds });

const report: SessionHoursReport = {
    over: {
        total: 2,
        totalDeltaSeconds: 3960,
        preview: [entry('s2', 2000, 1, 2, 3600), entry('s1', 1000, 1, 1.1, 360)],
    },
    under: {
        total: 1,
        totalDeltaSeconds: 360,
        preview: [entry('s3', 3000, 1, 0.9, -360)],
    },
    missing: {
        total: 1,
        totalDeltaSeconds: 3600,
        preview: [entry('s4', 4000, 1, 0, 3600)],
    },
};

const scanSessionHours = jest.fn();
const recalibrateSessionHours = jest.fn();
const onClose = jest.fn();
const onRepaired = jest.fn();

beforeEach(() => {
    mockToast.mockClear();
    mockAlert.mockClear();
    mockConfirm.mockClear();
    onClose.mockClear();
    onRepaired.mockClear();
    scanSessionHours.mockReset();
    recalibrateSessionHours.mockReset();
    scanSessionHours.mockResolvedValue(report);
    recalibrateSessionHours.mockResolvedValue({ repaired: 2, skipped: 0 });
    (window as any).api = { scanSessionHours, recalibrateSessionHours };
});

const renderDialog = (value: SessionHoursReport = report) => {
    scanSessionHours.mockResolvedValue(value);
    const view = render(
        <AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />
    );
    return view;
};

/** Lets the scan promise settle inside `act`, like the real IPC round-trip. */
const flushScan = async () => {
    await act(async () => {
        await Promise.resolve();
    });
};

const rowTitle = (id: string) =>
    new RegExp(`^\\(pomodoro id: ${id}\\) \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$`);

describe('AppHoursCalibrationDialog', () => {
    it('previews each group with a labelled pomodoro id, time and totals', async () => {
        renderDialog();
        await flushScan();

        expect(await screen.findByText(rowTitle('s2'))).toBeTruthy();
        expect(screen.getByText(rowTitle('s1'))).toBeTruthy();
        expect(screen.getByText(rowTitle('s3'))).toBeTruthy();
        expect(screen.getByText(rowTitle('s4'))).toBeTruthy();
        expect(screen.getByText('Total 1h · Apps 2h · more 1h')).toBeTruthy();
        expect(screen.getByText('Total 1h · Apps 1h 6m · more 6m')).toBeTruthy();

        const [over, under] = screen.getAllByRole('checkbox') as HTMLInputElement[];
        expect(over.checked).toBe(true);
        expect(under.checked).toBe(false);
    });

    it('hints that overflowing groups continue in the log, and stays quiet at the preview limit', async () => {
        const preview = Array.from({ length: 10 }, (_, index) =>
            entry(`p${index}`, 1000 + index, 1, 1.5, 1800)
        );
        const overflowing: SessionHoursReport = {
            over: { total: 12, totalDeltaSeconds: 12 * 1800, preview },
            under: { total: 10, totalDeltaSeconds: 10 * 1800, preview },
            missing: { total: 0, totalDeltaSeconds: 0, preview: [] },
        };
        renderDialog(overflowing);
        await flushScan();

        expect(
            await screen.findByText('2 more entries — see the log for all entries')
        ).toBeTruthy();
        expect(screen.queryByText(/10 more entries/)).toBeNull();
    });

    it('counts the selected groups without putting the number on the apply button', async () => {
        renderDialog();
        await flushScan();
        await screen.findByText(rowTitle('s2'));

        const apply = screen.getByRole('button', { name: 'Calibrate' });
        expect(apply).toBeTruthy();
        expect(screen.getByText('2 pomodoros selected')).toBeTruthy();

        fireEvent.click(screen.getAllByRole('checkbox')[1]);

        expect(screen.getByRole('button', { name: 'Calibrate' })).toBeTruthy();
        expect(screen.getByText('3 pomodoros selected')).toBeTruthy();
    });

    it('calibrates the selected groups and reloads the store', async () => {
        renderDialog();
        await flushScan();
        await screen.findByText(rowTitle('s2'));

        fireEvent.click(screen.getByRole('button', { name: 'Calibrate' }));
        expect(mockConfirm).toHaveBeenCalledTimes(1);

        const config = mockConfirm.mock.calls[0][0];
        await act(async () => {
            await config.onOk();
        });

        expect(recalibrateSessionHours).toHaveBeenCalledWith({ over: true, under: false });
        expect(mockToast).toHaveBeenCalled();
        expect(onRepaired).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('treats a completely calibrated database as clean and lists every group', async () => {
        const empty: SessionHoursReport = {
            over: { total: 0, totalDeltaSeconds: 0, preview: [] },
            under: { total: 0, totalDeltaSeconds: 0, preview: [] },
            missing: { total: 0, totalDeltaSeconds: 0, preview: [] },
        };
        scanSessionHours.mockResolvedValue(empty);
        render(<AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />);
        await flushScan();

        expect(await screen.findByText(/already adds up/i)).toBeTruthy();
        expect(screen.getByText('App time exceeds the total (0)')).toBeTruthy();
        expect(screen.getByText('App time falls short of the total (0)')).toBeTruthy();
        expect(screen.getByText('No app breakdown (0)')).toBeTruthy();
        expect(screen.queryByText(/no longer adds up/)).toBeNull();
        expect(screen.queryByText(/Together they add/)).toBeNull();
        expect(screen.queryByText(/cannot be attributed/)).toBeNull();
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.getAllByRole('separator')).toHaveLength(3);
    });

    it('shows the missing-only summary and still lists the clean groups', async () => {
        const missingOnly: SessionHoursReport = {
            over: { total: 0, totalDeltaSeconds: 0, preview: [] },
            under: { total: 0, totalDeltaSeconds: 0, preview: [] },
            missing: {
                total: 2,
                totalDeltaSeconds: 7200,
                preview: [entry('s4', 4000, 1, 0, 3600), entry('s5', 5000, 1, 0, 3600)],
            },
        };
        renderDialog(missingOnly);
        await flushScan();

        expect(
            await screen.findByText('App time adds up, but 2 pomodoros have no app breakdown')
        ).toBeTruthy();
        expect(screen.getByText('App time exceeds the total (0)')).toBeTruthy();
        expect(screen.getByText('App time falls short of the total (0)')).toBeTruthy();
        expect(screen.getByText('No app breakdown (2)')).toBeTruthy();
        expect(screen.queryByText(/no longer adds up/)).toBeNull();
        expect(screen.queryByText(/Together they add/)).toBeNull();
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.getAllByRole('separator')).toHaveLength(3);
    });

    it('uses the singular summary when only one pomodoro has no app breakdown', async () => {
        const missingOnly: SessionHoursReport = {
            over: { total: 0, totalDeltaSeconds: 0, preview: [] },
            under: { total: 0, totalDeltaSeconds: 0, preview: [] },
            missing: {
                total: 1,
                totalDeltaSeconds: 3600,
                preview: [entry('s4', 4000, 1, 0, 3600)],
            },
        };
        renderDialog(missingOnly);
        await flushScan();

        expect(
            await screen.findByText('App time adds up, but 1 pomodoro has no app breakdown')
        ).toBeTruthy();
    });

    it('shows the reading status in the dialog while the scan is pending', async () => {
        let resolveScan: (value: SessionHoursReport) => void = () => {};
        scanSessionHours.mockReturnValue(
            new Promise((resolve) => {
                resolveScan = resolve;
            })
        );
        render(<AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />);

        expect(screen.getByRole('status').textContent).toBe('Reading pomodoros…');
        // The scan cannot be cancelled, so the dialog stays open (no X, the
        // Cancel button is disabled and neither Esc nor a mask click closes it).
        const dialog = screen.getByRole('dialog', { name: 'Calibrate App Hours' });
        expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();
        const cancel = within(dialog).getByRole('button', {
            name: 'Cancel',
        }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);
        fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
        const wrap = dialog.parentElement as HTMLElement;
        fireEvent.mouseDown(wrap);
        fireEvent.click(wrap);
        fireEvent.click(cancel);
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => {
            resolveScan(report);
            await Promise.resolve();
        });
        expect(await screen.findByText(rowTitle('s2'))).toBeTruthy();
        // Once the report is there, closing works again.
        const openWrap = screen.getByRole('dialog').parentElement as HTMLElement;
        fireEvent.mouseDown(openWrap);
        fireEvent.click(openWrap);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('passes the standalone log flag to the scan request', async () => {
        render(
            <AppHoursCalibrationDialog open logScan onClose={onClose} onRepaired={onRepaired} />
        );
        await flushScan();
        expect(scanSessionHours).toHaveBeenLastCalledWith(true);

        scanSessionHours.mockClear();
        render(<AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />);
        await flushScan();
        expect(scanSessionHours).toHaveBeenLastCalledWith(false);
    });

    it('reports a scan failure instead of showing an empty dialog', async () => {
        scanSessionHours.mockRejectedValue(new Error('db is locked'));
        render(<AppHoursCalibrationDialog open onClose={onClose} onRepaired={onRepaired} />);

        await act(async () => {
            await Promise.resolve();
        });

        expect(mockAlert).toHaveBeenCalledTimes(1);
        expect(mockAlert.mock.calls[0][0].content).toContain('db is locked');
        expect(screen.getByText('Could Not Read Pomodoros')).toBeTruthy();
        expect(screen.queryByText(/already adds up/i)).toBeNull();
    });
});
