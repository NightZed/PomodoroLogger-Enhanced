/**
 * The card editor keeps its estimate in minutes internally, because the same
 * number can be typed in hours, minutes or pomodoros. Only the editor knows
 * that unit: the card still stores hours (`spentTimeInHour.estimated`) and
 * every other view keeps reading hours.
 */

/**
 * A pomodoro is a fixed 25 minutes here on purpose. This is a planning unit,
 * not the running timer: changing the focus length in Settings must not
 * silently re-price estimates that were already written down.
 */
export const POMODORO_MINUTES = 25;

export type EstimateUnit = 'pomodoro' | 'minute' | 'hour';

interface UnitSpec {
    /** Minutes one unit stands for. */
    minutesPerUnit: number;
    /** Digits kept after the decimal point, so what is shown is what is stored. */
    precision: number;
    step: number;
    max: number;
}

export const ESTIMATE_UNITS: Record<EstimateUnit, UnitSpec> = {
    pomodoro: { minutesPerUnit: POMODORO_MINUTES, precision: 1, step: 1, max: 240 },
    minute: { minutesPerUnit: 1, precision: 1, step: 5, max: 6000 },
    hour: { minutesPerUnit: 60, precision: 2, step: 0.25, max: 100 },
};

/** Clicking the unit button walks this order. */
export const ESTIMATE_UNIT_ORDER: EstimateUnit[] = ['pomodoro', 'minute', 'hour'];

export const nextEstimateUnit = (unit: EstimateUnit): EstimateUnit =>
    ESTIMATE_UNIT_ORDER[(ESTIMATE_UNIT_ORDER.indexOf(unit) + 1) % ESTIMATE_UNIT_ORDER.length];

const roundTo = (value: number, digits: number) => {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
};

/** Stored hours → the editor's minutes. Zero and empty both mean "not estimated". */
export const hoursToMinutes = (hours: number | undefined): number | undefined => {
    if (!hours || !Number.isFinite(hours)) {
        return undefined;
    }
    return roundTo(hours * 60, 1);
};

/** The editor's minutes → what `spentTimeInHour.estimated` stores. */
export const minutesToHours = (minutes: number | undefined): number => (minutes ? minutes / 60 : 0);

/** Minutes → the number shown in `unit`, rounded to that unit's precision. */
export const minutesToUnit = (
    minutes: number | undefined,
    unit: EstimateUnit
): number | undefined => {
    if (minutes === undefined || minutes === null || !Number.isFinite(minutes)) {
        return undefined;
    }
    return roundTo(minutes / ESTIMATE_UNITS[unit].minutesPerUnit, ESTIMATE_UNITS[unit].precision);
};

/**
 * The number typed in `unit` → minutes. The value is rounded to the unit's own
 * precision first, so a number the field cannot fully show never reaches the
 * database.
 */
export const unitToMinutes = (
    value: number | string | null | undefined,
    unit: EstimateUnit
): number | undefined => {
    if (value === null || value === undefined || value === '') {
        return undefined;
    }
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return undefined;
    }
    const rounded = roundTo(numeric, ESTIMATE_UNITS[unit].precision);
    return roundTo(rounded * ESTIMATE_UNITS[unit].minutesPerUnit, 1);
};

/**
 * The unit the editor opens with. It survives closing the dialog and leaving
 * the page, but nothing is written to disk: a restart starts on pomodoros.
 */
let rememberedUnit: EstimateUnit = 'pomodoro';

export const rememberedEstimateUnit = (): EstimateUnit => rememberedUnit;

export const rememberEstimateUnit = (unit: EstimateUnit) => {
    rememberedUnit = unit;
};
