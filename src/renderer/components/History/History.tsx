import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Card, Col, Row, Select, Spin, Statistic } from 'antd';
import { HistoryActionCreatorTypes, HistoryState } from './action';
import {
    GridCalendar,
    MONTH_KEYS,
} from '../../../components/Visualization/GridCalendar/GridCalendar';
import styled from 'styled-components';
import { AggPomodoroInfo, getTimeSpentDataFromRecords, TimeSpentData } from './op';
import { roundHours } from '../../../shared/hours';
import { WordCloud } from '../Visualization/WordCloud';
import { KanbanBoardState } from '../Kanban/Board/action';
import { TITLE_BAR_HEIGHT } from '../AppTitleBar/tokens';
import { debounce } from 'lodash';
import { pageScrollBar } from '../../style/scrollbar';
import { PomodoroNumView } from '../Timer/PomodoroNumView';
import { PomodoroRecord } from '../../monitor/type';
import { formatTimeYMD } from '../Visualization/Timeline';
import { BadgeHolder } from '../Kanban/style/Badge';
import { PomodoroDot } from '../Visualization/PomodoroDot';
import { TimeBadge } from '../../../components/Visualization/Badge/Badge';
import { workers } from '../../workers';
import { Card as CardState } from '../Kanban/type';
import { TimeTreemap } from '../../../components/Visualization/TimeTreemap';
import { BoardTimeline } from '../../../components/Visualization/BoardTimeline';
import { SessionDayEditor } from './SessionDayEditor';
import { BoardPicker } from '../Kanban/BoardPicker';
import { pressable } from '../../../components/common/pressable';
import { todayStart, tomorrowStart } from '../../monitor/day';
import { useI18n } from '../../i18n';
import { SIGNAL_RED } from '../../theme/tokens';

const { Option } = Select;

type YearChoice = number | 'all';
/** For the month picker: every month of the chosen year. */
type MonthChoice = number | 'all';
const ALL_TIME = 'all' as const;
const ALL_MONTHS = 'all' as const;
const SUB_CONTAINER_MIN_WIDTH = 736;
const SUB_CONTAINER_MAX_WIDTH = 1200;
/** Horizontal padding (12px each side) plus the scrollbar border and gutter (4 + 4 each side). */
const PAGE_INLINE_CHROME = 12 * 2 + 4 * 2 + 4 * 2;
/** One entry per (board, year, month); 4 was too few once months came along. */
const MAX_AGG_CACHE_ENTRIES = 16;
/**
 * `loading` is the only state that shows spinners. A failed aggregation has to
 * end in `error`: the request can fail or time out (the db worker only has so
 * much budget for a 15MB session file), and a swallowed rejection used to leave
 * the page spinning forever, because the effect blanks `aggInfo` before it asks.
 */
type LoadStatus = 'loading' | 'ready' | 'error';

/**
 * A stable empty list: the timeline keeps its lane while a day is loading, and
 * a fresh `[]` on every render would rebuild its segments each time.
 */
const NO_RECORDS: PomodoroRecord[] = [];
/** Stable empty heat-map data: keeps the calendar mounted at its final size while loading. */
const EMPTY_CALENDAR_DATA = Object.freeze({});
/** Fixed chart column measure: a wide container caps the charts at 1000px. */
const widthFor = (measuredWidth: number) => (measuredWidth > 1060 ? 1000 : measuredWidth - 60);
/**
 * Width before the container has been measured: the same bounds as
 * `SubContainer`, with the page's inline chrome taken off the window. It has
 * to agree with the measured value, not just be close: `GridCalendar`
 * transitions its cells over 0.4s, so a wider first width visibly shrinks into
 * place when the page opens.
 */
const initialCalendarWidth = () =>
    widthFor(
        Math.max(
            SUB_CONTAINER_MIN_WIDTH,
            Math.min(SUB_CONTAINER_MAX_WIDTH, document.body.clientWidth - PAGE_INLINE_CHROME)
        )
    );

const EMPTY_AGG_INFO: AggPomodoroInfo = {
    agg: {
        day: undefined,
        month: undefined,
        week: undefined,
    },
    total: {
        count: undefined,
        usedTime: undefined,
    },
    calendarCount: undefined,
    timeSpent: undefined,
    wordWeights: undefined,
    timeOfDay: undefined,
};

const Container = styled.div`
    overflow-y: auto;
    margin: 0;
    color: var(--pl-text);
    /* The vertical padding stays at 20px; only the horizontal one gives up the
       8px that pageScrollBar's border and gutter take (12 + 4 + 4 = 20). */
    padding: 20px 12px;
    height: calc(100vh - ${TITLE_BAR_HEIGHT}px);
    ${pageScrollBar}

    & .history-stat-card {
        cursor: pointer;

        &:hover {
            border-color: var(--pl-accent);
        }
    }

    & .history-month-filter.ant-select-disabled .ant-select-selector {
        background-color: var(--pl-bg-sunken) !important;
    }

    & .visible-pomodoros-view {
        transform-origin: 0 0;
        transition: transform 150ms;
        margin: 6px;
        height: 28px;
    }

    & .invisible-pomodoros-view {
        transform: scale(1, 0);
        margin: 6px;
        height: 28px;
    }
`;

const SubContainer = styled.div`
    max-width: ${SUB_CONTAINER_MAX_WIDTH}px;
    min-width: ${SUB_CONTAINER_MIN_WIDTH}px;
    margin: 0 auto;
`;

const ChartContainer = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
`;

const CalendarBox = styled.div<{ $width: number }>`
    position: relative;
    width: ${(props) => props.$width}px;
`;

const CalendarLoadingOverlay = styled.div`
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
`;

/**
 * The calendar and every chart below it are laid out at `calendarWidth`; the
 * timeline measures its own box, so this slot is what pins it to that same
 * width instead of letting `width: 100%` grow to the whole column.
 */
const TimelineSlot = styled.div<{ $width: number }>`
    width: ${(props) => props.$width}px;
`;

/**
 * Stand-in for the old board `Select`: same footprint, but it opens the
 * shared board picker (search, sort, hidden marker) instead of a dropdown
 * that grows unbounded. Text left-aligns like the select did.
 */
const BoardFilterButton = styled.button<{ $chosen: boolean }>`
    width: 200px;
    height: 32px;
    padding: 0 11px;
    border: 1px solid var(--pl-border);
    border-radius: 6px;
    background-color: var(--pl-bg-elevated);
    color: ${({ $chosen }) => ($chosen ? 'var(--pl-text)' : 'var(--pl-text-secondary)')};
    font-size: 14px;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover {
        border-color: var(--pl-accent);
    }
`;

interface Props extends HistoryActionCreatorTypes, HistoryState {
    chosenId?: string;
    boards: KanbanBoardState;
    chooseRecord: (r: PomodoroRecord) => void;
    getCardsByBoardId: (boardId: string | undefined) => CardState[];
    calendarBaseColor: string;
    chartUsesBoardColors: boolean;
}

export const History: React.FunctionComponent<Props> = React.memo((props: Props) => {
    const { t } = useI18n();
    const [targetDate, setTargetDate] = useState<undefined | [number, number, number]>(undefined);
    const [shownPomodoros, setPomodoros] = useState<undefined | PomodoroRecord[]>(undefined);
    const [selectedDateTimeSpent, setSelectedDateTimeSpent] = useState<undefined | TimeSpentData>(
        undefined
    );
    const [selectedDateWordWeights, setSelectedDateWordWeights] = useState<
        undefined | [string, number][]
    >(undefined);
    const [chosenYear, setChosenYear] = useState<YearChoice>(new Date().getFullYear());
    // Opens on the whole chosen year, matching what the view showed before the
    // month picker existed; picking a month narrows it. Every month is always
    // selectable, one without records simply aggregates to nothing.
    const [chosenMonth, setChosenMonth] = useState<MonthChoice>(ALL_MONTHS);
    /**
     * The "This week" stat card narrows the view to the current week without
     * touching the year/month pickers. While it is on, the year/month pair
     * keeps its displayed value but no longer decides the range; picking a
     * year, month or calendar day clears it.
     */
    const [weekFilter, setWeekFilter] = useState(false);
    const [aggInfo, setAggInfo] = useState<AggPomodoroInfo>(EMPTY_AGG_INFO);
    const [status, setStatus] = useState<LoadStatus>('loading');
    const [errorMsg, setErrorMsg] = useState<string | undefined>(undefined);
    // Bumped by the retry button to re-run the aggregation effect as is.
    const [reloadToken, setReloadToken] = useState(0);
    // The per-day editor: its Save changes sessions and cards, so both the
    // aggregation and the selected day's records have to be re-read.
    const [editorOpen, setEditorOpen] = useState(false);
    const [boardPickerOpen, setBoardPickerOpen] = useState(false);
    /**
     * The board picked in the filter dialog, held until the dialog's close
     * transition finishes (`onClosed`). Dispatching it right away makes
     * History switch to its loading state (unmounting the charts, clearing
     * the calendar) in the same commit as the close, and that render blocks
     * the close animation for a moment. A ref, not state: the pending pick
     * needs no render of its own before the dialog closes.
     */
    const pendingBoardPick = useRef<{ boardId?: string } | null>(null);
    const container = useRef<HTMLDivElement | null>(null);
    const [calendarWidth, setCalendarWidth] = useState(initialCalendarWidth);

    const resizeEffect = () => {
        // Measure before the first paint: starting from the window width would
        // render the calendar at the wrong size for a frame and then let it
        // shrink once the debounced measurement lands.
        const initialWidth = container.current?.clientWidth ?? 0;
        if (initialWidth > 0) {
            setCalendarWidth(widthFor(initialWidth));
        }

        const measure = debounce(() => {
            const measuredWidth = container.current?.clientWidth ?? 0;
            if (measuredWidth <= 0) {
                return;
            }

            setCalendarWidth(widthFor(measuredWidth));
        }, 200);
        window.addEventListener('resize', measure);

        const element = container.current;
        let observer: ResizeObserver | undefined;
        if (element && typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(() => measure());
            observer.observe(element);
        }

        return () => {
            measure.cancel();
            observer?.disconnect();
            window.removeEventListener('resize', measure);
        };
    };

    useLayoutEffect(resizeEffect, []);

    /**
     * Drops the calendar day being inspected so the view follows the range
     * filters again. Called explicitly by the actions that change a range,
     * rather than from the aggregation callback: "Today" sets year/month and
     * the day together, and a callback that always cleared the day would undo
     * that pick.
     */
    const clearSelectedDate = React.useCallback(() => {
        setTargetDate(undefined);
        setSelectedDateTimeSpent(undefined);
        setSelectedDateWordWeights(undefined);
        setPomodoros(undefined);
    }, []);

    // A different board or a reloaded dataset invalidates the day being
    // inspected; year/month changes clear the day at their call sites because
    // the stat-card shortcuts change both in one action.
    useEffect(() => {
        clearSelectedDate();
    }, [props.chosenId, props.expiringKey, reloadToken, clearSelectedDate]);

    // Cache aggregated results per (board, year, month, week) so switching back and
    // forth is instant. Cleared whenever expiringKey changes (a new pomodoro record
    // landed, so cached aggregates may be stale).
    const aggCache = useRef(new Map<string, AggPomodoroInfo>());
    const lastExpiringKey = useRef(props.expiringKey);
    useEffect(() => {
        const cache = aggCache.current;
        return () => {
            cache.clear();
        };
    }, []);

    const cacheAggregation = (key: string, value: AggPomodoroInfo) => {
        const cache = aggCache.current;
        cache.delete(key);
        cache.set(key, value);
        while (cache.size > MAX_AGG_CACHE_ENTRIES) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey === undefined) {
                break;
            }
            cache.delete(oldestKey);
        }
    };

    useEffect(() => {
        let cancelled = false;
        if (lastExpiringKey.current !== props.expiringKey) {
            lastExpiringKey.current = props.expiringKey;
            aggCache.current.clear();
        }

        const now = new Date();
        const dayStart = todayStart(now);
        const weekStart = dayStart - now.getDay() * 86400 * 1000;
        // `weekStart` is in the key: a page left open across Sunday must not
        // reuse the previous week's cached "This week" result.
        const cacheKey = `${props.chosenId ?? 'all'}|${chosenYear}|${chosenMonth}|${
            weekFilter ? `week:${weekStart}` : 'range'
        }`;
        const cached = aggCache.current.get(cacheKey);
        if (cached) {
            aggCache.current.delete(cacheKey);
            aggCache.current.set(cacheKey, cached);
            setAggInfo(cached);
            setStatus('ready');
            setErrorMsg(undefined);
            return () => {
                cancelled = true;
            };
        }

        // Reset the stale aggregation immediately so the UI shows the same
        // Loading state as on first open, and the previous year's/board's
        // charts (and their memory) are released right away. `status` is what
        // the UI keys off, so a rejected request lands in `error` below instead
        // of leaving these empty values spinning forever.
        setAggInfo(EMPTY_AGG_INFO);
        setStatus('loading');
        setErrorMsg(undefined);
        // Avoid using outdated cache; And use worker to avoid db blocking the process
        // Load on demand to avoid pulling the whole session DB into the renderer:
        //  - records since the week/month boundary feed the Today/Week/Month stats;
        //  - records of the chosen year (or All time) feed the calendar, which keeps
        //    its full-year window whatever month is picked;
        //  - `periodRange` asks the repository for a separate month query with `apps`
        //    for the badge / treemap / word cloud, while the year scan stays scalar
        //    for the calendar; picking `All` months drops the range so those views
        //    cover the whole year again;
        //  - with All time no range is sent and a single query covers both the recent
        //    stats and the full view.
        // The whole aggregation runs in the main-process aggregation child
        // (aggHistory op), so raw records never cross to the renderer thread and
        // only the small aggregated result is transferred back. That child also
        // resolves board names from the kanban DB, which is why `props.boards`
        // is not part of the dependency list below: loading/renaming a board
        // must not re-run the aggregation and throw the page back into Loading.
        const db = workers.dbWorkers.sessionDB;
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const recentStart = Math.min(monthStart, weekStart);
        const searchArg = props.chosenId === undefined ? {} : { boardId: props.chosenId };
        // Both ends: the Today/Week/Month cards are computed from this query,
        // and a session dated in the future (clock moved forward, then back)
        // would otherwise stay counted as "today" until it is deleted.
        const recentArg = {
            ...searchArg,
            startTime: { $gte: recentStart, $lt: tomorrowStart(now) },
        };
        let yearArg: any = searchArg;
        let periodRange: { from: number; to: number } | undefined = undefined;
        if (chosenYear !== ALL_TIME) {
            yearArg = {
                ...searchArg,
                startTime: {
                    $gte: new Date(chosenYear, 0, 1).getTime(),
                    $lt: new Date(chosenYear + 1, 0, 1).getTime(),
                },
            };
            // `All` months means "no narrowing": the worker then falls back to the
            // year records, which restores the previous whole-year badge/charts.
            // `new Date(year, 12, 1)` rolls over to January on its own, so December
            // needs no special case.
            if (!weekFilter && chosenMonth !== ALL_MONTHS) {
                periodRange = {
                    from: new Date(chosenYear, chosenMonth - 1, 1).getTime(),
                    to: new Date(chosenYear, chosenMonth, 1).getTime(),
                };
            }
        }
        if (weekFilter) {
            // The week shortcut keeps the year/month pickers as they are, so the
            // week range replaces whatever range the pickers would have produced.
            periodRange = { from: weekStart, to: tomorrowStart(now) };
        }

        db.aggHistory({
            recentQuery: chosenYear === ALL_TIME ? undefined : recentArg,
            yearQuery: yearArg,
            periodRange,
        })
            .then((ans: AggPomodoroInfo) => {
                if (cancelled) {
                    return;
                }

                cacheAggregation(cacheKey, ans);
                setAggInfo(ans);
                setStatus('ready');
                setErrorMsg(undefined);
            })
            .catch((err) => {
                console.error('[History] failed to load aggregation', err);
                if (cancelled) {
                    return;
                }

                setStatus('error');
                setErrorMsg(err instanceof Error ? err.message : String(err));
            });
        return () => {
            cancelled = true;
        };
    }, [props.chosenId, props.expiringKey, chosenYear, chosenMonth, weekFilter, reloadToken]);

    const retry = () => {
        setReloadToken((token) => token + 1);
    };
    useEffect(() => {
        if (targetDate == null) {
            return;
        }

        let cancelled = false;
        const db = workers.dbWorkers.sessionDB;
        const dateStart = new Date(targetDate[0], targetDate[1] - 1, targetDate[2]);
        const nextDay = new Date(targetDate[0], targetDate[1] - 1, targetDate[2] + 1);
        const boardId = props.chosenId;
        const searchArg =
            boardId === undefined
                ? { startTime: { $lt: nextDay.getTime(), $gte: dateStart.getTime() } }
                : {
                      boardId,
                      startTime: { $lt: nextDay.getTime(), $gte: dateStart.getTime() },
                  };
        setPomodoros(undefined);
        setSelectedDateTimeSpent(undefined);
        setSelectedDateWordWeights(undefined);
        db.find(searchArg, {}).then(async (docs) => {
            if (cancelled) {
                return;
            }
            setPomodoros(
                docs.length ? [...docs].sort((a, b) => a.startTime - b.startTime) : undefined
            );
            const [timeSpent, wordWeights] = await Promise.all([
                getTimeSpentDataFromRecords(docs),
                workers.tokenizer.tokenize(docs, []),
            ]);
            if (!cancelled) {
                setSelectedDateTimeSpent(timeSpent);
                setSelectedDateWordWeights(wordWeights);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [targetDate, props.chosenId, reloadToken, props.expiringKey]);

    const onBoardClick = (name: string) => {
        const v = Object.values(props.boards).find((v) => v.name === name);
        if (v) {
            props.setChosenBoardId(v._id);
        }
    };

    const clickDate = React.useCallback((year: number, month: number, day: number) => {
        // Picking a calendar day shows that day's records; it also leaves the
        // week shortcut, while the year/month pickers keep their values.
        setWeekFilter(false);
        setTargetDate([year, month, day]);
    }, []);

    const applyRange = (year: YearChoice, month: MonthChoice) => {
        clearSelectedDate();
        setWeekFilter(false);
        setChosenYear(year);
        setChosenMonth(month);
    };

    const selectToday = () => {
        const today = new Date();
        applyRange(today.getFullYear(), today.getMonth() + 1);
        setTargetDate([today.getFullYear(), today.getMonth() + 1, today.getDate()]);
    };

    const selectThisWeek = () => {
        clearSelectedDate();
        setWeekFilter((active) => !active);
    };

    const selectThisMonth = () => {
        const today = new Date();
        applyRange(today.getFullYear(), today.getMonth() + 1);
    };

    const today = new Date();
    const isTodaySelected =
        !weekFilter &&
        targetDate != null &&
        targetDate[0] === today.getFullYear() &&
        targetDate[1] === today.getMonth() + 1 &&
        targetDate[2] === today.getDate();
    const isThisMonthSelected =
        !weekFilter &&
        targetDate == null &&
        chosenYear === today.getFullYear() &&
        chosenMonth === today.getMonth() + 1;

    const chosenBoardName =
        props.chosenId === undefined
            ? undefined
            : (props.boards[props.chosenId]?.name ?? t('history.sessionEditor.unknownBoard'));
    const boardFilterLabel = chosenBoardName ?? t('history.boardFilter');

    // Feed the calendar only with data of the currently selected year, so a stale
    // aggregation from the previous selection never meets the new calendar window
    // while the new query is still in flight.
    const calendarData = React.useMemo(() => {
        if (chosenYear === ALL_TIME || !aggInfo.calendarCount) {
            return aggInfo.calendarCount;
        }

        const yearStart = new Date(chosenYear, 0, 1).getTime();
        const nextYearStart = new Date(chosenYear + 1, 0, 1).getTime();
        const ans: typeof aggInfo.calendarCount = {};
        for (const key in aggInfo.calendarCount) {
            const timestamp = parseInt(key, 10);
            if (timestamp >= yearStart && timestamp < nextYearStart) {
                ans[key] = aggInfo.calendarCount[key];
            }
        }
        return ans;
    }, [aggInfo, chosenYear]);

    // All time shows the full current-year calendar, so anchor the window to the year end.
    // Picking a month never moves this window: the heat map stays on the whole year,
    // the charts below it just describe the selected month.
    const calendarTill = new Date(
        chosenYear === ALL_TIME ? new Date().getFullYear() : chosenYear,
        11,
        31
    ).getTime();

    const shownTimeSpent = targetDate == null ? aggInfo.timeSpent : selectedDateTimeSpent;
    const shownWordWeights = targetDate == null ? aggInfo.wordWeights : selectedDateWordWeights;

    // Kept as the same Statistic in every state: the title and the content row
    // are what give the card its height, so swapping in the generic Loading
    // block while a load runs made the card shrink once the data arrived.
    const statSlot = (slot: {
        loaded: { count: number; hours: number } | undefined;
        title: string;
        color: string;
        active: boolean;
        onClick: () => void;
    }) => {
        const { loaded, title, color, active, onClick } = slot;
        const loading = loaded == null && status !== 'error';
        return (
            <Card
                {...pressable()}
                className="history-stat-card"
                aria-pressed={active}
                style={active ? { borderColor: 'var(--pl-accent)' } : undefined}
                onClick={onClick}
            >
                <Statistic
                    title={title}
                    value={loaded != null ? loaded.count : status === 'error' ? '-' : 0}
                    precision={loaded != null ? 0 : undefined}
                    /* `roundHours` first, the same normalization the treemap
                       subtitles and the calendar use: a raw float sum of
                       25-minute sessions can land below the .25 boundary and
                       print one decimal lower than every other widget. */
                    suffix={
                        loaded != null ? `(${roundHours(loaded.hours).toFixed(1)}h)` : undefined
                    }
                    styles={{ content: { color } }}
                    valueRender={loading ? () => <Spin size="small" /> : undefined}
                />
            </Card>
        );
    };

    return (
        <Container>
            <SubContainer ref={container}>
                <Row style={{ marginBottom: 20, display: 'flex', alignItems: 'center' }}>
                    <BoardFilterButton
                        type="button"
                        aria-haspopup="dialog"
                        $chosen={chosenBoardName !== undefined}
                        onClick={() => setBoardPickerOpen(true)}
                    >
                        {boardFilterLabel}
                    </BoardFilterButton>
                    {/* Short enough that the month picker fits beside it without
                        pushing the badges around. */}
                    <Select
                        onChange={(v: any) => applyRange(v as YearChoice, chosenMonth)}
                        value={chosenYear}
                        style={{ width: 90, marginLeft: 10 }}
                    >
                        <Option value={ALL_TIME} key="all-time">
                            {t('history.allTime')}
                        </Option>
                        {Array.from(
                            { length: new Date().getFullYear() - 2018 + 1 },
                            (_, i) => 2018 + i
                        )
                            .reverse()
                            .map((y) => (
                                <Option value={y} key={y}>
                                    {y}
                                </Option>
                            ))}
                    </Select>
                    {/* All time has no month dimension to narrow, so the picker
                        greys out instead of pretending to filter something. */}
                    <Select
                        onChange={(v: any) =>
                            applyRange(chosenYear, v === ALL_MONTHS ? ALL_MONTHS : Number(v))
                        }
                        value={chosenMonth}
                        disabled={chosenYear === ALL_TIME}
                        className="history-month-filter"
                        style={{ width: 70, marginLeft: 10 }}
                    >
                        <Option value={ALL_MONTHS} key="all-months">
                            {t('history.all')}
                        </Option>
                        {MONTH_KEYS.map((key, i) => (
                            <Option value={i + 1} key={key}>
                                {t(key)}
                            </Option>
                        ))}
                    </Select>
                    <BadgeHolder style={{ marginLeft: 10 }}>
                        {aggInfo.total.count != null ? (
                            <PomodoroDot num={aggInfo.total.count} />
                        ) : undefined}
                        {aggInfo.total.usedTime != null ? (
                            <TimeBadge spentTime={aggInfo.total.usedTime} leftTime={0} />
                        ) : undefined}
                    </BadgeHolder>
                </Row>
                <Row gutter={16}>
                    <Col span={8}>
                        {statSlot({
                            loaded: aggInfo.agg.day,
                            title: t('history.pomodorosToday'),
                            color: '#3f8600',
                            active: isTodaySelected,
                            onClick: selectToday,
                        })}
                    </Col>
                    <Col span={8}>
                        {statSlot({
                            loaded: aggInfo.agg.week,
                            title: t('history.pomodorosThisWeek'),
                            color: '#3f8600',
                            active: weekFilter,
                            onClick: selectThisWeek,
                        })}
                    </Col>
                    <Col span={8}>
                        {statSlot({
                            loaded: aggInfo.agg.month,
                            title: t('history.pomodorosThisMonth'),
                            color: SIGNAL_RED,
                            active: isThisMonthSelected,
                            onClick: selectThisMonth,
                        })}
                    </Col>
                </Row>
                {status === 'error' ? (
                    <Card style={{ textAlign: 'center' }}>
                        <div
                            style={{
                                fontSize: 14,
                                color: 'var(--pl-text-secondary)',
                                marginBottom: 12,
                            }}
                        >
                            {t('history.loadFailed', errorMsg ?? '')}
                        </div>
                        <Button type="primary" onClick={retry}>
                            {t('common.retry')}
                        </Button>
                    </Card>
                ) : calendarWidth > 670 ? (
                    <ChartContainer>
                        {/* The calendar stays mounted at its final size through
                            loading; replacing the whole chart column with a
                            generic Loading block made the calendar and
                            everything under it jump and resize on arrival. */}
                        <CalendarBox $width={calendarWidth}>
                            <GridCalendar
                                data={calendarData ?? EMPTY_CALENDAR_DATA}
                                width={calendarWidth}
                                clickDate={clickDate}
                                till={calendarTill}
                                baseColor={props.calendarBaseColor}
                                // With `All` months nothing is singled out, so no label is bolded.
                                highlightMonth={
                                    chosenYear === ALL_TIME || chosenMonth === ALL_MONTHS
                                        ? undefined
                                        : chosenMonth
                                }
                            />
                            {status === 'loading' ? (
                                <CalendarLoadingOverlay>
                                    <Spin size="large" />
                                </CalendarLoadingOverlay>
                            ) : undefined}
                        </CalendarBox>
                        <div
                            className={
                                shownPomodoros
                                    ? 'visible-pomodoros-view'
                                    : 'invisible-pomodoros-view'
                            }
                        >
                            <span
                                style={{
                                    fontSize: 14,
                                    color: 'var(--pl-text-secondary)',
                                    margin: '0 5px',
                                    display: 'inline-block',
                                }}
                            >
                                {shownPomodoros
                                    ? formatTimeYMD(shownPomodoros[0].startTime)
                                    : t('history.noData')}
                            </span>
                            <PomodoroNumView
                                inline={true}
                                pomodoros={shownPomodoros || []}
                                showNum={false}
                                chooseRecord={props.chooseRecord}
                            />
                            {shownPomodoros ? (
                                <Button
                                    size="small"
                                    style={{ marginLeft: 8 }}
                                    onClick={() => setEditorOpen(true)}
                                >
                                    {t('history.manage')}
                                </Button>
                            ) : undefined}
                        </div>
                        {/* Always mounted, and it follows the same scope as the
                            charts below: a picked date draws that day's sessions,
                            otherwise the lane shows when the filtered range was
                            worked. Both modes share one box, so nothing below
                            ever moves. */}
                        <TimelineSlot $width={calendarWidth}>
                            <BoardTimeline
                                records={shownPomodoros ?? NO_RECORDS}
                                timeOfDay={targetDate == null ? aggInfo.timeOfDay : undefined}
                                boards={props.boards}
                                useManualBoardColors={props.chartUsesBoardColors}
                                onChooseRecord={props.chooseRecord}
                            />
                        </TimelineSlot>
                        {status !== 'loading' &&
                            (aggInfo.total.count === 0 ? (
                                <div
                                    style={{
                                        fontSize: 14,
                                        color: 'var(--pl-text-secondary)',
                                        margin: '20px 0',
                                        textAlign: 'center',
                                    }}
                                >
                                    {t('history.noRecords')}
                                </div>
                            ) : (
                                <>
                                    <TimeTreemap
                                        {...(shownTimeSpent || { boardData: [], appData: [] })}
                                        width={calendarWidth}
                                        onBoardClick={onBoardClick}
                                        boards={props.boards}
                                        useManualBoardColors={props.chartUsesBoardColors}
                                    />
                                    <WordCloud
                                        weights={shownWordWeights || []}
                                        width={calendarWidth}
                                        height={calendarWidth * 0.6}
                                    />
                                </>
                            ))}
                    </ChartContainer>
                ) : undefined}
            </SubContainer>
            <SessionDayEditor
                open={editorOpen}
                records={shownPomodoros ?? []}
                onClose={() => setEditorOpen(false)}
                // Sessions and cards both changed; the aggregation effect and
                // the selected day's query read the same token.
                onSaved={() => setReloadToken((token) => token + 1)}
            />
            <BoardPicker
                open={boardPickerOpen}
                value={props.chosenId}
                /* In a filter, "nothing picked" means every board, not a
                   session detached from its board. */
                allowNone
                noneLabel={t('history.allBoards')}
                onPick={(boardId) => {
                    pendingBoardPick.current = { boardId };
                    setBoardPickerOpen(false);
                }}
                onClose={() => {
                    pendingBoardPick.current = null;
                    setBoardPickerOpen(false);
                }}
                onClosed={() => {
                    const pending = pendingBoardPick.current;
                    pendingBoardPick.current = null;
                    if (pending !== null) {
                        props.setChosenBoardId(pending.boardId);
                    }
                }}
            />
        </Container>
    );
});
