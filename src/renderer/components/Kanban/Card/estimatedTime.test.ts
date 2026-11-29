import {
    hoursToMinutes,
    minutesToHours,
    minutesToUnit,
    nextEstimateUnit,
    rememberedEstimateUnit,
    rememberEstimateUnit,
    unitToMinutes,
} from './estimatedTime';

describe('estimate units', () => {
    afterEach(() => rememberEstimateUnit('pomodoro'));

    it('converts stored hours to the editor minutes', () => {
        expect(hoursToMinutes(0.5)).toBe(30);
        expect(hoursToMinutes(0.42)).toBe(25.2);
        expect(hoursToMinutes(0)).toBeUndefined();
        expect(hoursToMinutes(undefined)).toBeUndefined();
    });

    it('converts editor minutes back to the stored hours', () => {
        expect(minutesToHours(30)).toBe(0.5);
        expect(minutesToHours(25)).toBeCloseTo(25 / 60, 10);
        expect(minutesToHours(undefined)).toBe(0);
    });

    it('shows minutes in the selected unit, rounded to that unit precision', () => {
        expect(minutesToUnit(25, 'pomodoro')).toBe(1);
        expect(minutesToUnit(30, 'pomodoro')).toBe(1.2);
        // 0.42h is 25.2 minutes; two decimals are what the hour field shows.
        expect(minutesToUnit(25.2, 'hour')).toBe(0.42);
        expect(minutesToUnit(12.5, 'minute')).toBe(12.5);
        expect(minutesToUnit(undefined, 'hour')).toBeUndefined();
    });

    it('reads the typed number as minutes', () => {
        expect(unitToMinutes(1, 'pomodoro')).toBe(25);
        expect(unitToMinutes(1.2, 'pomodoro')).toBe(30);
        expect(unitToMinutes(0.42, 'hour')).toBe(25.2);
        expect(unitToMinutes(12.5, 'minute')).toBe(12.5);
        expect(unitToMinutes('3', 'minute')).toBe(3);
        expect(unitToMinutes(null, 'hour')).toBeUndefined();
    });

    it('drops digits the field cannot show instead of storing them', () => {
        // The pomodoro field keeps one decimal. A typed 1.25 is shown as 1.3,
        // so it must not be stored as 31.25 minutes behind that display.
        expect(unitToMinutes(1.25, 'pomodoro')).toBe(32.5);
    });

    it('keeps the shown value stable across a full cycle through every unit', () => {
        const minutes = unitToMinutes(0.42, 'hour') as number; // 25.2
        for (const unit of ['pomodoro', 'minute', 'hour'] as const) {
            const shown = minutesToUnit(minutes, unit) as number;
            const afterSwitch = minutesToUnit(unitToMinutes(shown, unit), 'hour');
            expect([unit, afterSwitch]).toEqual([unit, 0.42]);
        }
    });

    it('walks pomodoro → minute → hour and wraps', () => {
        expect(nextEstimateUnit('pomodoro')).toBe('minute');
        expect(nextEstimateUnit('minute')).toBe('hour');
        expect(nextEstimateUnit('hour')).toBe('pomodoro');
    });

    it('remembers the unit for the rest of the run', () => {
        expect(rememberedEstimateUnit()).toBe('pomodoro');
        rememberEstimateUnit('hour');
        expect(rememberedEstimateUnit()).toBe('hour');
    });
});
