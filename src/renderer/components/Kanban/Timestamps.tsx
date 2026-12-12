import React, { FC } from 'react';
import { CheckCircleFilled, CheckCircleOutlined, ClockCircleOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { formatDayTime } from '../../utils';
import { t } from '../../i18n';

/**
 * The created / completed timestamps of a card or board.
 *
 * They sit on one row and the word before each time is replaced by an icon:
 * a card's title block is the compact place, and two 11px lines of
 * "Created: 2026-01-05 14:30" ate the space of a whole content row. The icon's
 * accessible name keeps the meaning for screen readers — they still hear
 * "Created" before the time.
 */

const TimestampRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 10px;
    color: var(--pl-text-tertiary);
    font-size: 11px;
    line-height: 1.2;
`;

const TimestampItem = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;

    .anticon {
        font-size: 12px;
    }
`;

/**
 * A clock says "this is a point in time"; the checks separate a card that is
 * still in the done list from one that kept its last completion after being
 * dragged out (filled vs outlined).
 */
type TimestampKind = 'created' | 'completed' | 'lastCompleted';

const ICON_BY_KIND: Record<TimestampKind, React.ComponentType<{ 'aria-label'?: string }>> = {
    created: ClockCircleOutlined,
    completed: CheckCircleFilled,
    lastCompleted: CheckCircleOutlined,
};

const LABEL_KEY_BY_KIND = {
    created: 'kanban.card.created',
    completed: 'kanban.card.completed',
    lastCompleted: 'kanban.card.lastCompleted',
} as const;

const Timestamp: FC<{ time: number; kind: TimestampKind }> = ({ time, kind }) => {
    const Icon = ICON_BY_KIND[kind];
    const label = t(LABEL_KEY_BY_KIND[kind]);

    return (
        <TimestampItem>
            <Icon aria-label={label} />
            {formatDayTime(time)}
        </TimestampItem>
    );
};

/** The creation time alone, for headers that have nothing else to show. */
export const CreatedAt: FC<{ time: number }> = ({ time }) => (
    <TimestampRow>
        <Timestamp time={time} kind="created" />
    </TimestampRow>
);

export interface CardTimestampsProps {
    createdTime?: number;
    completedTime?: number;
    // whether the card currently sits in the board's done list
    isInDoneList: boolean;
}

/**
 * A card's timestamps share one row. Cards in the done list show when they
 * were completed; cards dragged out again keep showing their last completion.
 */
export const CardTimestamps: FC<CardTimestampsProps> = ({
    createdTime,
    completedTime,
    isInDoneList,
}) => {
    if (createdTime === undefined && completedTime === undefined) {
        return null;
    }

    return (
        <TimestampRow>
            {createdTime !== undefined ? (
                <Timestamp time={createdTime} kind="created" />
            ) : undefined}
            {completedTime !== undefined ? (
                <Timestamp
                    time={completedTime}
                    kind={isInDoneList ? 'completed' : 'lastCompleted'}
                />
            ) : undefined}
        </TimestampRow>
    );
};
