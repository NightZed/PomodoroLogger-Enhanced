import React, { useState, MouseEvent } from 'react';
import { actions as timerActions, TimerManager } from '../../Timer/action';
import { connect } from 'react-redux';
import { RootState } from '../../../reducers';
import { actions } from './action';
import { actions as kanbanActions } from '../action';
import { Dispatch } from 'redux';
import styled, { keyframes } from 'styled-components';
import { CardsState } from '../Card/action';
import { Button, Divider } from 'antd';
import { AntdIcon as Icon } from '../../antdIcon';
import { feedback, FEEDBACK_MESSAGES } from '../../feedback';
import { AccuracyReadout, TimeBadge } from '../../../../components/Visualization/Badge/Badge';
import { accuracyGrade, cardPercentageError } from './accuracy';
import formatMarkdown from '../Card/formatMarkdown';
import { IdTrend } from '../../Visualization/BoardTrend';
import { CreatedAt } from '../Timestamps';
import { BadgeHolder } from '../style/Badge';
import { t } from '../../../i18n';
import { Markdown } from '../style/Markdown';
import { ListsCountBar } from '../../Visualization/Bar';
import { PomodoroDot } from '../../Visualization/PomodoroDot';
import { KanbanBoard, ListsState } from '../type';
import { useThemeTokens } from '../../../theme/useThemeTokens';
import { createBoardMarkColorOf } from '../../../../components/Visualization/boardColors';
import { BoardMarkIcon, resolveBoardMark } from '../boardMarks';
import type { KanbanBoardState } from './action';
import { memorizeDispatchToProps } from '../../../utils';
import { PlayPauseButton } from './PlayPauseButton';
import { Pin } from '../../../../components/common/Pin/Pin';
import { Hint } from '../../../../components/common/Hint/Hint';
import { pressable } from '../../../../components/common/pressable';

const BriefCard = styled.div<{ $dimmed?: boolean }>`
    word-break: break-word;
    position: relative;
    opacity: ${({ $dimmed }) => ($dimmed ? 0.6 : 1)};
    /* Keep the card a stacking context so the negative-z-index shadow
       pseudo-element paints above the card's own background (but below the
       content) instead of disappearing behind it. */
    isolation: isolate;
    display: block;
    padding: 6px;
    background-color: var(--pl-bg-elevated);
    color: var(--pl-text);
    margin: 6px;
    border-radius: 6px;
    width: 260px;
    min-height: 100px;
    cursor: pointer;

    /* The shadow used to be a box-shadow transition on the card itself.
       Shadows are paint-only: every frame of every hovered card re-rasterized
       the blur, and sweeping the mouse across the grid kept several of those
       transitions alive at once. Painting the shadow once on hover (instead of
       fading a layer) is the cheapest option: there is no per-frame work at
       all while the pointer moves from card to card. */
    &::before {
        content: '';
        position: absolute;
        inset: 0;
        z-index: -1;
        border-radius: inherit;
        box-shadow: 2px 2px 4px 4px var(--pl-shadow);
        opacity: 0;
        pointer-events: none;
    }

    &:hover {
        z-index: 100;

        &::before {
            opacity: 1;
        }

        /* Hover-only visuals are CSS driven so crossing a card does not
           re-render it. The pin's opacity is also handled here (see Pin). */
        .pl-trend {
            opacity: 1;
        }

        .pl-pin .anticon {
            opacity: 1;
        }
    }

    .pl-trend {
        opacity: 0;
    }
`;

/**
 * Pointer dwell required before the hover-only trend chart is mounted. A card
 * crossed during a fast sweep never reaches this, so it never runs a session
 * query or builds an SVG; hovering to read the trend still feels immediate.
 */
export const TREND_HOVER_DELAY_MS = 200;

/**
 * Once the pointer has left a card, its chart only stays mounted for a short
 * while: it is invisible anyway (CSS opacity), and every mounted chart keeps
 * an SVG, a gradient and 30 data points alive. Unmounting it after this idle
 * period keeps the grid's resident DOM proportional to the cards the user
 * actually looks at. Remounting is cheap because the aggregated data is
 * module-cached (see BoardTrend) and the reveal cover has already been
 * dropped, so a later hover shows the chart immediately with no query and no
 * animation.
 */
export const TREND_UNMOUNT_DELAY_MS = 30 * 1000;

/**
 * The trend chart used to be revealed by an infinite `clip-path` animation on
 * the SVG. `clip-path` is a paint property, so Chromium re-rasterized the
 * gradient-stroked path on every frame for as long as a board card was
 * hovered (and briefly for every card crossed during a fast sweep).
 *
 * The reveal now slides one solid cover with `transform` only. It plays once,
 * the first time this card's chart is shown: after that the cover is removed,
 * so sweeping the pointer across already visited cards starts no animation at
 * all and leaves the chart completely static. With the 200ms dwell the cover
 * finishes sliding after ~0.45s, keeping the whole first reveal under 0.5s.
 */
const trendReveal = keyframes`
    0% {
        transform: translateX(0);
    }
    100% {
        transform: translateX(100%);
    }
`;

/* Horizontal padding of the card's Content block. The trend overlay is
   absolutely positioned against Content's padding box, so it has to offset
   itself by the same amount to line up with the text and stay inside the
   card. (Width: 100% used to start at the content edge but measure the full
   padding box, pushing the chart -- and its solid reveal cover -- a few
   pixels past the card's right edge.) */
const CONTENT_HORIZONTAL_PADDING = 8;

const AnimTrend = styled.div`
    position: absolute;
    left: ${CONTENT_HORIZONTAL_PADDING}px;
    right: ${CONTENT_HORIZONTAL_PADDING}px;
    height: 40px;
    z-index: -1;
    bottom: 16px;
    /* The cover slides past the chart bounds; clip it to the chart area. */
    overflow: hidden;
    pointer-events: none;
`;

const TrendChart = styled.div`
    width: 100%;
    height: 100%;
    opacity: 0.5;
`;

/* The cover slides off to the right and stops there. It is only rendered for
   the first reveal (the component unmounts it on animation end), so moving
   the pointer across already visited cards does not start any animation. */
const TrendCover = styled.div`
    position: absolute;
    inset: 0;
    background-color: var(--pl-bg-elevated);
    animation: ${trendReveal} 0.2s linear 0.05s 1 both;
`;

const Content = styled.div`
    position: relative;
    padding: 0 ${CONTENT_HORIZONTAL_PADDING}px;
`;

/**
 * The card keeps exactly one line for its description. It used to render the
 * whole Markdown body, so a long description made one card taller than its
 * neighbours; the grid is meant to be scanned, and the full text is still one
 * hover away (a Hint, same as the card's title).
 *
 * The whole body is still rendered, but every block is folded into the single
 * row so the line fills up with the opening words of the description instead
 * of stopping at its first paragraph. Any block that cannot be read on one
 * line (images, tables) is dropped.
 */
const BriefDescription = styled(Markdown)`
    /* 20px of text plus 6px above and below. The previous one-line layout
       carried the Markdown padding and two sticky fade strips, so this row is
       still shorter than before -- but the text is no longer flush against the
       row's edges. */
    height: 32px;
    line-height: 20px;
    padding: 6px 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    /* The sticky fade strips are in-flow and used to add ~13px; a one-line
       row has nothing to fade. */
    &::before,
    &::after {
        display: none;
    }

    br,
    img,
    table {
        display: none;
    }

    p,
    h1,
    h2,
    h3,
    h4,
    h5,
    h6,
    ul,
    ol,
    li,
    blockquote,
    pre {
        display: inline;
        margin: 0 !important;
        padding: 0;
        font-size: inherit;
        font-weight: inherit;
        line-height: inherit;
        white-space: inherit;
    }

    li + li::before {
        content: ' · ';
    }

    /* Tags carry a taller line-height for their pill background; inside the
       fixed 20px row that would crop the pill. */
    .pl-tag {
        line-height: inherit;
    }
`;

const TitleIcon = styled.span`
    display: inline-flex;
    align-items: center;
    margin-right: 4px;
    flex: none;
`;

const Header = styled.div`
    margin-top: 6px;
    margin-bottom: 4px;
    padding: 0 6px;
    display: flex;
    justify-content: space-between;

    .header-left {
        display: flex;
        flex-direction: column;
        min-width: 0;
    }

    h1 {
        max-width: 180px;
        min-width: 0;
        margin: 0;
        display: flex;
        align-items: center;
        font-size: 16px;

        .brief-title {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            min-width: 0;
        }
    }
`;

interface InputProps {
    // Receives the board id so the overview can pass one stable callback for
    // every card instead of a fresh closure per card and render.
    onClick?: (boardId: string) => void;
}

interface Props extends KanbanBoard, InputProps {
    /** All boards, needed for the stable derived colour of this board. */
    allBoards?: KanbanBoardState;
    setCurrentBoardAsFocusingTarget: () => void;
    timerManager?: TimerManager;
    isTimerRunning: boolean;
    configure: () => void;
    listsById: ListsState;
    cardsById: CardsState;
    setPin: (pin: boolean) => void;
    isFocusingOnThisBoard: boolean;
}

const _BoardBrief: React.FC<Props> = React.memo((props: Props) => {
    const {
        name,
        doneList,
        onClick,
        isFocusingOnThisBoard,
        isTimerRunning,
        relatedSessions = [],
        _id,
        timerManager,
        setCurrentBoardAsFocusingTarget,
        setPin,
        pin,
        icon,
        colorStyle: savedColorStyle,
        allBoards,
    } = props;
    const { tokens } = useThemeTokens();
    const surface = tokens.bgElevated;
    const mark = React.useMemo(
        () =>
            resolveBoardMark(
                { name, colorStyle: savedColorStyle },
                createBoardMarkColorOf(allBoards, tokens, surface),
                surface
            ),
        [allBoards, tokens, name, savedColorStyle, surface]
    );
    // Keep the hook order stable even while a removed board is still being
    // rendered with an undefined id. The early return now happens after every
    // hook below.
    //
    // Hover styling (shadow, pin, chart visibility) is pure CSS, so crossing a
    // card no longer renders this component. These handlers only wait for a
    // dwell before lazily mounting the trend chart.
    //
    // The trend chart used to mount (and issue its per-board session query) as
    // soon as the pointer touched a card. Mount it on the first sustained
    // hover, then keep it so later hovers are instant.
    const [showTrend, setShowTrend] = useState(false);
    // The reveal animation is a first-run affordance only. Once the cover has
    // finished sliding off, drop it: later hovers then show the chart
    // immediately with no animation or compositing work.
    const [trendRevealed, setTrendRevealed] = useState(false);
    const onTrendRevealEnd = React.useCallback(() => setTrendRevealed(true), []);
    const trendTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const trendUnmountTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const cancelTrendTimer = React.useCallback(() => {
        if (trendTimer.current !== null) {
            clearTimeout(trendTimer.current);
            trendTimer.current = null;
        }
    }, []);
    const cancelTrendUnmountTimer = React.useCallback(() => {
        if (trendUnmountTimer.current !== null) {
            clearTimeout(trendUnmountTimer.current);
            trendUnmountTimer.current = null;
        }
    }, []);
    const onMouseEnter = () => {
        // The pointer came back before the idle unmount fired: keep the chart.
        cancelTrendUnmountTimer();
        if (showTrend || trendTimer.current !== null) {
            return;
        }
        trendTimer.current = setTimeout(() => {
            trendTimer.current = null;
            setShowTrend(true);
        }, TREND_HOVER_DELAY_MS);
    };
    const onMouseLeave = () => {
        cancelTrendTimer();
        if (!showTrend || trendUnmountTimer.current !== null) {
            return;
        }
        // Drop the invisible SVG after a while instead of keeping one per
        // visited card in the DOM for the lifetime of the overview.
        trendUnmountTimer.current = setTimeout(() => {
            trendUnmountTimer.current = null;
            setShowTrend(false);
        }, TREND_UNMOUNT_DELAY_MS);
    };
    React.useEffect(
        () => () => {
            cancelTrendTimer();
            cancelTrendUnmountTimer();
        },
        [cancelTrendTimer, cancelTrendUnmountTimer]
    );

    // Aggregating every card of this board ran on each render (including the
    // hover state updates below). It only depends on the board's own lists and
    // cards, so memoize it and avoid mutating the store's card objects.
    const { estimatedLeftTimeSum, errorSum, n, showErr } = React.useMemo(() => {
        let estimatedLeft = 0;
        let errorSum_ = 0;
        let doneCount = 0;
        let showErr_ = false;
        const lists = props.lists ?? [];
        const listsById = props.listsById ?? {};
        const cardsById = props.cardsById ?? {};

        for (const listId of lists) {
            const list = listsById[listId];
            if (list === undefined) {
                continue;
            }

            const isDone = listId === doneList;
            for (const cardId of list.cards) {
                const card = cardsById[cardId];
                if (card === undefined) {
                    continue;
                }

                const { actual, estimated } = card.spentTimeInHour;
                const err = cardPercentageError(card, isDone);
                if (err !== undefined) {
                    errorSum_ += err;
                    showErr_ = true;
                }

                estimatedLeft += isDone ? 0 : Math.max(0, estimated - actual);
                if (isDone) {
                    doneCount += 1;
                }
            }
        }

        return {
            estimatedLeftTimeSum: estimatedLeft,
            errorSum: errorSum_,
            n: doneCount,
            showErr: showErr_,
        };
    }, [props.lists, props.listsById, props.cardsById, doneList]);

    // Spent time is the board's, not the sum of its cards: a pomodoro that was
    // never assigned to a card (or whose card was deleted) still happened on
    // this board. The card totals below only answer "how much is left".
    const actualTimeSum = props.spentHours ?? 0;

    const descriptionHtml = React.useMemo(
        () => (props.description ? formatMarkdown(props.description) : undefined),
        [props.description]
    );

    // The tooltip gets the readable text of the whole description (block
    // boundaries become spaces) rather than the Markdown source with its
    // syntax. The row renders the full body and clips it to one line.
    const descriptionText = React.useMemo(() => {
        if (!descriptionHtml) {
            return '';
        }
        const holder = document.createElement('div');
        holder.innerHTML = descriptionHtml.replace(/<\/(p|li|h[1-6]|blockquote|pre|tr)>/gi, '$& ');
        return (holder.textContent ?? '').replace(/\s+/g, ' ').trim();
    }, [descriptionHtml]);

    const avgErr = errorSum / n;
    // A letter grade rather than the number: the card only needs the rating,
    // and the table already prints the percentage. Both come from the same
    // mean, computed in `accuracy.ts`.
    const accGrade = accuracyGrade(avgErr);

    const onSettingClick = (event: any) => {
        event.preventDefault();
        event.stopPropagation();
        props.configure();
        props.onSettingClick?.(props._id);
    };

    const onStartFocusingClick = React.useCallback(
        (event: MouseEvent) => {
            event.stopPropagation();
            setCurrentBoardAsFocusingTarget();
            if (!timerManager) {
                return;
            }

            if (isFocusingOnThisBoard && isTimerRunning) {
                timerManager.pause();
                feedback.toast({ kind: 'info', content: FEEDBACK_MESSAGES.kanban.paused });
            } else {
                timerManager.start(_id);
                feedback.toast({
                    kind: 'success',
                    content: FEEDBACK_MESSAGES.kanban.startFocusing,
                });
            }
        },
        [_id, isFocusingOnThisBoard, isTimerRunning, timerManager, setCurrentBoardAsFocusingTarget]
    );
    const onPinClick = React.useCallback(() => setPin(!pin), [setPin, pin]);

    if (props._id === undefined) {
        return <></>;
    }
    const cardKeyboard = onClick
        ? {
              ...pressable(),
              role: 'article',
              onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
                  if (event.target !== event.currentTarget) {
                      return;
                  }
                  if (event.key !== 'Enter' && event.key !== ' ') {
                      return;
                  }
                  event.preventDefault();
                  event.currentTarget.click();
              },
          }
        : {};

    return (
        <BriefCard
            {...cardKeyboard}
            $dimmed={!!props.hidden}
            role="article"
            aria-label={name}
            onClick={onClick ? () => onClick(props._id) : undefined}
            onMouseLeave={onMouseLeave}
            onMouseEnter={onMouseEnter}
            className={'kanban-brief-card'}
            data-tour={'kanban-brief-card'}
            style={mark.surfaceStyle}
        >
            <Header>
                <div className="header-left">
                    <h1>
                        {icon ? (
                            <TitleIcon>
                                <BoardMarkIcon
                                    icon={icon}
                                    color={mark.visual.iconColor}
                                    size={17}
                                />
                            </TitleIcon>
                        ) : undefined}
                        <Hint kind="live" label={name}>
                            <span className="brief-title">{name}</span>
                        </Hint>
                        <Pin
                            isPin={!!props.pin}
                            onClick={onPinClick}
                            style={{ marginLeft: 4 }}
                            aria-label={t('kanban.brief.pin')}
                        />
                    </h1>
                    {props.createdTime !== undefined ? (
                        <CreatedAt time={props.createdTime} />
                    ) : undefined}
                </div>
                <span>
                    <PlayPauseButton
                        onClick={onStartFocusingClick}
                        showPlay={!(isFocusingOnThisBoard && isTimerRunning)}
                        size={'small'}
                    />
                    {props.onSettingClick ? (
                        <Hint label={t('kanban.page.editBoard')}>
                            <Button
                                type={'default'}
                                icon={<Icon type={'setting'} />}
                                shape={'circle'}
                                onClick={onSettingClick}
                                size={'small'}
                                aria-label={t('kanban.page.editBoard')}
                            />
                        </Hint>
                    ) : undefined}
                </span>
            </Header>
            <Content>
                {/* Always rendered: the row is part of the card's fixed
                    height, so boards with and without a description line up. */}
                <Hint kind="live" label={descriptionText || undefined} maxWidth={400}>
                    <BriefDescription dangerouslySetInnerHTML={{ __html: descriptionHtml ?? '' }} />
                </Hint>
                <ListsCountBar
                    boardId={props._id}
                    height={props.createdTime !== undefined ? 26 : 40}
                />
                {relatedSessions.length && showTrend ? (
                    // The chart is decorative SVG with no text, so it needs an
                    // accessible name: tests observe its presence through it,
                    // and a screen reader gets something other than "image".
                    <AnimTrend className="pl-trend" role={'img'} aria-label={t('chart.trend')}>
                        <TrendChart>
                            <IdTrend boardId={props._id} sessionCount={relatedSessions.length} />
                        </TrendChart>
                        {trendRevealed ? undefined : (
                            <TrendCover onAnimationEnd={onTrendRevealEnd} />
                        )}
                    </AnimTrend>
                ) : undefined}
            </Content>
            <Divider style={{ margin: '6px 0' }} />
            <BadgeHolder>
                <PomodoroDot num={relatedSessions.length} />
                {actualTimeSum + estimatedLeftTimeSum ? (
                    <TimeBadge spentTime={actualTimeSum} leftTime={estimatedLeftTimeSum} />
                ) : undefined}
                {showErr ? (
                    <AccuracyReadout value={accGrade} title={t('kanban.brief.accuracy')} />
                ) : undefined}
            </BadgeHolder>
        </BriefCard>
    );
});

interface InputProps {
    boardId: string;
    onSettingClick?: (boardId: string) => void;
}

const memorizedMapping = memorizeDispatchToProps(
    (dispatch: Dispatch, props: InputProps) => ({
        setCurrentBoardAsFocusingTarget: () => {
            dispatch(timerActions.setBoardId(props.boardId));
        },
        configure: () => {
            dispatch(kanbanActions.setConfiguringBoardId(props.boardId));
        },
        setPin: (pin: boolean) => {
            actions.setPin(props.boardId, pin)(dispatch);
        },
    }),
    (props: InputProps) => ({
        setCurrentBoardAsFocusingTarget: [props.boardId],
        configure: [props.boardId],
        setPin: [props.boardId],
    })
);

export const BoardBrief = connect(
    (state: RootState, props: InputProps) => ({
        ...state.kanban.boards[props.boardId],
        allBoards: state.kanban.boards,
        listsById: state.kanban.lists,
        cardsById: state.kanban.cards,
        isFocusingOnThisBoard: state.timer.boardId === props.boardId,
        isTimerRunning: state.timer.isRunning && state.timer.isFocusing,
        timerManager: state.timer.timerManager,
    }),
    memorizedMapping
)(_BoardBrief);
