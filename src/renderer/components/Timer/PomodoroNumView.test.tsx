import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { PomodoroNumView } from './PomodoroNumView';
import type { PomodoroRecord } from '../../monitor/type';

const record = (startTime: number): PomodoroRecord => ({
    _id: 's1',
    startTime,
    apps: {},
    spentTimeInHour: 0.5,
    switchTimes: 0,
});

const start = new Date(2026, 10, 11, 9, 5).getTime();

afterEach(cleanup);

it('names a dot by its hour and minute by default', () => {
    const view = render(<PomodoroNumView pomodoros={[record(start)]} />);

    expect(view.getByRole('img', { name: '09:05' })).toBeTruthy();
});

it('lets the caller name the dot with a fuller timestamp', () => {
    const view = render(
        <PomodoroNumView pomodoros={[record(start)]} startTimeLabel={() => '2026-11-11 09:05'} />
    );

    expect(view.getByRole('img', { name: '2026-11-11 09:05' })).toBeTruthy();
});

it('hands the clicked dot to the caller', () => {
    const chooseRecord = jest.fn();
    const view = render(
        <PomodoroNumView pomodoros={[record(start)]} chooseRecord={chooseRecord} />
    );

    fireEvent.click(view.getByRole('img', { name: '09:05' }));

    expect(chooseRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }));
});
