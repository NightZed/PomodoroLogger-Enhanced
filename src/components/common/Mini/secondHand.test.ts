import {
    DEGREES_PER_SECOND,
    SECOND_HAND_START,
    SecondHandState,
    advanceSecondHand,
    isSecondHandVisible,
} from './secondHand';

/** Feed a sequence of countdown values and collect the angle painted each time. */
const walk = (values: (number | undefined)[]): (number | undefined)[] => {
    let state: SecondHandState = SECOND_HAND_START;
    return values.map((value) => {
        const next = advanceSecondHand(state, value);
        state = next.state;
        return next.angle;
    });
};

describe('advanceSecondHand', () => {
    // Regression (37316d1): the strip is unmounted when the window switches to
    // the normal or compact layout, so its `handState` is rebuilt from the
    // countdown when it comes back. The first render used to hard-code 0deg,
    // which dropped the hand to 12 o'clock and kept that offset for the rest of
    // the session. 125s left means 55s into the current minute -> 330deg.
    it('anchors the first render to the countdown, not to 12 o clock', () => {
        expect(walk([125])).toEqual([DEGREES_PER_SECOND * 55]);
        // A round that starts on a whole minute still begins at 12 o'clock.
        expect(walk([120])).toEqual([0]);
    });

    it('adds one tick per elapsed second', () => {
        expect(walk([125, 124, 123])).toEqual([
            DEGREES_PER_SECOND * 55,
            DEGREES_PER_SECOND * 56,
            DEGREES_PER_SECOND * 57,
        ]);
    });

    // Regression: `secondsLeft % 60 * 6` walked counter-clockwise, and the
    // minute wrap (354deg -> 0deg) was interpolated by the CSS transition as a
    // full clockwise sweep -- the "spin then walk backwards" report. The
    // cumulative angle must keep growing across the wrap.
    it('keeps growing across the minute wrap', () => {
        expect(walk([65, 60, 59])).toEqual([
            DEGREES_PER_SECOND * 55,
            DEGREES_PER_SECOND * 60,
            DEGREES_PER_SECOND * 61,
        ]);
    });

    it('advances by the whole gap when renders are throttled', () => {
        expect(walk([125, 122])).toEqual([DEGREES_PER_SECOND * 55, DEGREES_PER_SECOND * 58]);
    });

    it('holds the detent while the value repeats (paused)', () => {
        expect(walk([125, 124, 124, 124, 123])).toEqual([
            DEGREES_PER_SECOND * 55,
            DEGREES_PER_SECOND * 56,
            DEGREES_PER_SECOND * 56,
            DEGREES_PER_SECOND * 56,
            DEGREES_PER_SECOND * 57,
        ]);
    });

    it('re-anchors when the countdown jumps up for a new round', () => {
        expect(walk([125, 120, 300, 299])).toEqual([
            DEGREES_PER_SECOND * 55,
            DEGREES_PER_SECOND * 60,
            0,
            DEGREES_PER_SECOND,
        ]);
    });

    it('drops the hand and the bookkeeping when the countdown disappears', () => {
        expect(walk([125, 124, undefined])).toEqual([
            DEGREES_PER_SECOND * 55,
            DEGREES_PER_SECOND * 56,
            undefined,
        ]);
        // The next round is anchored from its own countdown, not from the state
        // that preceded the gap.
        expect(walk([125, 124, undefined, 124])[3]).toBe(DEGREES_PER_SECOND * 56);
    });
});

describe('isSecondHandVisible', () => {
    it('shows for a running or paused session', () => {
        expect(isSecondHandVisible(false, true, 125)).toBe(true);
    });

    it('hides in every other state', () => {
        expect({
            confirming: isSecondHandVisible(true, true, undefined),
            noSession: isSecondHandVisible(false, false, undefined),
            noCountdown: isSecondHandVisible(false, true, undefined),
        }).toEqual({ confirming: false, noSession: false, noCountdown: false });
    });
});
