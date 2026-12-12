import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { CardTimestamps, CreatedAt } from './Timestamps';

// Local wall clock: the component formats in the same zone as the assertion.
const created = new Date(2026, 0, 5, 9, 5).getTime();
const completed = new Date(2026, 1, 6, 18, 30).getTime();

/**
 * The timestamps are text plus one icon each. What matters to a user (and to
 * a screen reader) is which time is which: the icon carries that name now
 * that the "Created:" word is gone.
 */
describe('card timestamps', () => {
    afterEach(cleanup);

    it('puts the created and completed times under their own icons', () => {
        render(
            <CardTimestamps createdTime={created} completedTime={completed} isInDoneList={true} />
        );

        expect(screen.getByRole('img', { name: 'Created' })).toBeTruthy();
        expect(screen.getByRole('img', { name: 'Completed' })).toBeTruthy();
        // Both timestamps keep the padded month/day and the clock.
        expect(screen.getByText('2026-01-05 09:05')).toBeTruthy();
        expect(screen.getByText('2026-02-06 18:30')).toBeTruthy();
    });

    it('marks a card in the done list as completed rather than last-completed', () => {
        const { rerender } = render(
            <CardTimestamps completedTime={completed} isInDoneList={true} />
        );
        expect(screen.getByRole('img', { name: 'Completed' })).toBeTruthy();

        // Dragged out of the done list the card keeps its last completion, and
        // the icon says so instead of claiming the card is still completed.
        rerender(<CardTimestamps completedTime={completed} isInDoneList={false} />);
        expect(screen.queryByRole('img', { name: 'Completed' })).toBeNull();
        expect(screen.getByRole('img', { name: 'Last completed' })).toBeTruthy();
    });

    it('renders nothing when neither time exists', () => {
        const { container } = render(<CardTimestamps isInDoneList={false} />);
        expect(container.firstChild).toBeNull();
    });

    it('keeps the created time on its own row for a board header', () => {
        render(<CreatedAt time={created} />);
        expect(screen.getByRole('img', { name: 'Created' })).toBeTruthy();
        expect(screen.getByText('2026-01-05 09:05')).toBeTruthy();
    });
});
