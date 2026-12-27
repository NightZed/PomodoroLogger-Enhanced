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

    fireEvent.click(view.getByRole('button', { name: '09:05' }));

    expect(chooseRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }));
});

it('puts each clickable dot in the tab order', () => {
    const view = render(<PomodoroNumView pomodoros={[record(start)]} chooseRecord={jest.fn()} />);
    const dot = view.getByRole('button', { name: '09:05' });

    expect(dot.tabIndex).toBe(0);
    dot.focus();
    expect(document.activeElement).toBe(dot);
});

it.each([
    ['Enter', 'Enter'],
    ['Space', ' '],
])('opens the focused dot with %s', (_label, key) => {
    const chooseRecord = jest.fn();
    const view = render(
        <PomodoroNumView pomodoros={[record(start)]} chooseRecord={chooseRecord} />
    );
    const dot = view.getByRole('button', { name: '09:05' });

    fireEvent.keyDown(dot, { key });

    expect(chooseRecord).toHaveBeenCalledWith(expect.objectContaining({ _id: 's1' }));
});

it('keeps dots read-only images when the caller passes no click handler', () => {
    const view = render(<PomodoroNumView pomodoros={[record(start)]} />);

    expect(view.getByRole('img', { name: '09:05' })).toBeTruthy();
    expect(view.queryByRole('button', { name: '09:05' })).toBeNull();
});

it('keeps the efficiency in a clickable dot accessible name', () => {
    const chooseRecord = jest.fn();
    const view = render(
        <PomodoroNumView
            pomodoros={[{ ...record(start), efficiency: 0.8 }]}
            chooseRecord={chooseRecord}
        />
    );

    expect(view.getByRole('button', { name: '09:05 Efficiency: 80%' })).toBeTruthy();
});
