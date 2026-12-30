import { Button, Divider } from 'antd';
import { AntdIcon as Icon, IconComponent } from '../antdIcon';
import { debounce } from 'lodash';
import React, { Component } from 'react';
import Hotkeys from '../Hotkeys';
import { isModalOpen } from '../popupLayer';
import styled from 'styled-components';
import { MiniLogger } from '../../../components/common/Mini/MiniLogger';
import { timeScale, __DEV__ } from '../../../config';
import { EfficiencyAnalyser } from '../../../shared/efficiency/efficiency';
import { normalizeAppHours } from '../../../shared/normalizeAppHours';
import { Monitor } from '../../monitor';
import { getTodaySessions } from '../../monitor/sessionManager';
import { todayStart } from '../../monitor/day';
import { PomodoroRecord } from '../../monitor/type';
import { RootState } from '../../reducers';
import { pageScrollBar, tabMaxHeight } from '../../style/scrollbar';
import { isShallowEqual, isShallowEqualByKeys } from '../../utils';
import { KanbanActionTypes } from '../Kanban/action';
import Board from '../Kanban/Board';
import { BoardActionTypes } from '../Kanban/Board/action';
import { HelpIcon } from '../UserGuide/HelpIcon';
import backIcon from '../../../res/back.svg';
import tomatoSvg from '../../../res/tomato.svg';
import { DARK_THEME_ID, LIGHT_THEME_ID, themeBaseOf } from '../../theme/tokens';
import { systemPrefersDark } from '../../theme/applyTheme';
import { COMPACT_TITLE_BAR_HEIGHT, TITLE_BAR_HEIGHT } from '../AppTitleBar/tokens';
import { PomodoroTimeTreemap } from '../Visualization/PomodoroTimeTreemap';
import { BoardTimeline } from '../../../components/Visualization/BoardTimeline';
import { useThemeTokens } from '../../theme/useThemeTokens';
import { createBoardColorOf } from '../../../components/Visualization/boardColors';
import { BoardMarkIcon, resolveBoardMark } from '../Kanban/boardMarks';
import type { KanbanBoard } from '../Kanban/type';
import { AsyncWordCloud } from '../Visualization/WordCloud';
import { deriveWindowMode } from '../pageUnload';
import { subscribeWindowHideIntent } from '../windowHideIntent';
import { LONG_BREAK_INTERVAL, TimerActionTypes as ThisActionTypes, uiStateNames } from './action';
import { FocusSelector } from './FocusSelector';
import { FocusStartWarning, getFocusStartWarningIfEnabled } from './focusStartWarning';
import { useI18n, t } from '../../i18n';
import { setTrayImageWithMadeIcon } from './iconMaker';
import { PomodoroNumView } from './PomodoroNumView';
import Progress from './Progress';
import { feedback, FEEDBACK_MESSAGES } from '../feedback';
import { reportRendererError } from '../../errorReporting';
import { playSound, soundName } from '../../sound';
import {
    countdownSeconds,
    effectiveMinFinishDuration,
    elapsedSeconds,
    focusedSeconds,
    hasSession,
    isFinishTooEarly,
    namedSessionAction,
    nextTickDelay,
    progressPercent,
    reminderSound,
    ringProgress,
    sessionRemainingMs,
    trayMenuItems,
    trayProgress,
    trayTooltip,
    TrayActionKey,
} from './sessionState';
import { TimerMask } from './SessionEndingMask';
import { nextMacroTask, waitUntil } from './wait';
import { Hint } from '../../../components/common/Hint/Hint';
import { pressable } from '../../../components/common/pressable';

/**
 * Stable style object: `AsyncWordCloud` is memoized, and a fresh literal here
 * would fail its shallow prop comparison on every countdown tick.
 */
const WORD_CLOUD_STYLE: React.CSSProperties = { margin: '0 auto' };

/**
 * Tick cadence while no session is running.
 *
 * There is no displayed second to align to; this only bounds how late a start
 * that missed its `requestAnimationFrame` kick is picked up. It is the previous
 * 500 ms cadence, kept so nothing gets slower.
 */
const IDLE_TICK_MS = 500;

const KanbanNameText = styled.span`
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const KanbanName = styled.h1`
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding-left: 12px;
    padding-right: 32px;
    font-size: 1.5em;
    transition: color 0.2s;
    user-select: none;
    cursor: pointer;
    &:hover {
        color: rgb(85, 87, 240);
    }
    .kanban-name-arrow {
        position: absolute;
        right: 28px;
        top: 50%;
        transform: translateY(-50%);
        height: 22px;
        width: 22px;
        padding: 0;
        font-size: 16px;
        line-height: 1;
        border: none;
        svg {
            transform: scaleX(-1);
        }
    }
`;

const CompactModeIcon = styled.span<{ $compact: boolean }>`
    display: inline-block;
    width: ${({ $compact }) => ($compact ? '14px' : '8px')};
    height: ${({ $compact }) => ($compact ? '8px' : '14px')};
    border: 1px solid currentColor;
    border-radius: 1px;
    vertical-align: middle;
`;

const ProgressTextContainer = styled.div`
    user-select: none;
    box-sizing: border-box;
    width: 100%;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
`;

/**
 * The mode line under the countdown. The mode can only be switched from the
 * button row now, so this is plain text and carries today's count as well.
 *
 * 0.48em is the old label's size: the wrapper was 0.6em and its label 0.8em,
 * so keeping the product leaves the line exactly as small as before.
 */
const ModeSummary = styled.div`
    font-size: 0.48em;
    user-select: none;
    white-space: nowrap;
`;

/**
 * The tomato for the mode line, taken from `res/tomato.svg`. The emoji renders
 * as a colour glyph or falls back to monochrome depending on the font in play;
 * the asset is filled with `currentColor` here so it follows the text colour
 * in both themes.
 *
 * 1em matches the emoji it replaces: the glyph sits on the text baseline at
 * roughly the cap height, so anything larger makes the line look oversized.
 */
const TomatoIcon = styled(tomatoSvg)`
    width: 1em;
    height: 1em;
    margin-right: 0.1em;
    vertical-align: -0.125em;
    fill: currentColor;
`;

const TimerLayout = styled.div<{ $compact: boolean }>`
    position: relative;
    /* 16px + the 4px border and 4px gutter pageScrollBar adds keeps the content
       edge at 24px, exactly where the old 24px padding put it. */
    padding: 0 16px;
    overflow-y: ${({ $compact }) => ($compact ? 'hidden' : 'auto')};
    width: 100%;
    height: calc(100vh - ${TITLE_BAR_HEIGHT}px);
    ${pageScrollBar}
    ${({ $compact }) =>
        $compact
            ? `
                height: calc(100vh - ${COMPACT_TITLE_BAR_HEIGHT}px);
                padding: 0 8px;
                /* No scrollbar in the compact strip, so the gutter and the
                   edge gap it needs would only eat into the narrow layout. */
                scrollbar-gutter: auto;
                border-left-width: 0;
                border-right-width: 0;
            `
            : ''}
`;

const TimerInnerLayout = styled.div<{ $compact: boolean }>`
    overflow-x: hidden;
    min-width: 350px;
    max-width: 850px;
    margin: 0 auto;
    padding-top: ${({ $compact }) => ($compact ? '16px' : '32px')};
    ${({ $compact }) =>
        $compact
            ? `
                min-width: 0;
                max-width: 380px;
                padding-top: 36px;
            `
            : ''}
`;

const Layout = styled.div`
    display: flex;
    flex: auto;
    flex-direction: row;
`;

/**
 * Stand-in for the page when one of its descendants threw while rendering.
 * Kept deliberately small: it must not be able to fail the same way.
 */
const ErrorFallback = styled.div`
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px;
    text-align: center;
    color: var(--pl-text);
`;

const ErrorFallbackTitle = styled.h2`
    margin: 0;
    font-size: 1.15em;
    font-weight: 600;
`;

const ErrorFallbackBody = styled.p`
    margin: 0;
    max-width: 420px;
    line-height: 1.6;
    color: var(--pl-text-secondary);
`;

const ErrorFallbackTime = styled.div`
    font-size: 1.6em;
    font-variant-numeric: tabular-nums;
`;

const ErrorFallbackActions = styled.div`
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 4px;
`;

const MySider = styled.aside`
    position: relative;
    flex: 0 0 300px;
    padding: 6px;
    border-right: 1px solid var(--pl-border);
    background-color: var(--pl-bg-sunken);
    float: left;
    box-shadow: 2px 0 6px 0 var(--pl-shadow);
    transition: margin-left 0.2s;
    ${tabMaxHeight}
`;

/** Stable style object: a fresh literal would break `TimerSider`'s memo comparison. */
const SIDER_TOGGLE_STYLE: React.CSSProperties = {
    position: 'absolute',
    right: 0,
    top: 20,
    marginRight: -15,
    zIndex: 50,
    boxShadow: '4px 0 6px -1px rgba(234, 234, 234, 0.6)',
};

/** Same reason as `SIDER_TOGGLE_STYLE`: `HelpIcon` is a connected memo component. */
const HELP_ICON_STYLE: React.CSSProperties = {
    position: 'absolute',
    zIndex: 50,
    bottom: 14,
    right: 14,
};

/**
 * The board sider of the Timer page.
 *
 * Memoized because `Timer` re-renders on every countdown tick (the local
 * `leftTime` / `secondsLeft` state). Rendered inline, the `aside`, its heading
 * and the two `Hint` triggers were rebuilt once a second although only the
 * board selection and the show/hide state can change them -- `Board` behind
 * them was already memoized, but the shell around it was not. Every prop here
 * is a scalar or a stable reference (`Timer`'s arrow-function handlers), so the
 * comparison holds; the translated labels come from `useI18n`, which
 * `useSyncExternalStore` re-renders through the memo on a language switch.
 */
const TimerSider: React.FC<{
    boardId: string;
    boardName?: string;
    board?: KanbanBoard;
    boards: RootState['kanban']['boards'];
    showSider: boolean;
    openBoard: () => void;
    toggleSider: () => void;
}> = React.memo(function TimerSider({
    boardId,
    boardName,
    board,
    boards,
    showSider,
    openBoard,
    toggleSider,
}) {
    const { t: translate } = useI18n();
    const { tokens } = useThemeTokens();
    const mark = resolveBoardMark(
        { name: boardName ?? '', color: board?.color, colorStyle: board?.colorStyle },
        createBoardColorOf(boards, tokens),
        tokens.bgSunken
    );
    return (
        <MySider style={{ marginLeft: showSider ? 0 : -300 }}>
            <KanbanName onClick={openBoard} style={mark.surfaceStyle}>
                {board?.icon ? (
                    <BoardMarkIcon icon={board.icon} color={mark.visual.iconColor} size={17} />
                ) : undefined}
                <KanbanNameText>{boardName}</KanbanNameText>
                <Hint label={translate('timer.sider.openBoard')}>
                    <Button
                        className={'kanban-name-arrow'}
                        aria-label={translate('timer.sider.openBoard')}
                    >
                        <IconComponent component={backIcon} />
                    </Button>
                </Hint>
            </KanbanName>
            <Board boardId={boardId} preview={true} showHeader={false} />
            <Hint label={translate('timer.controls.toggleSider')}>
                <Button
                    icon={<Icon type={'more'} />}
                    aria-label={translate('timer.controls.toggleSider')}
                    style={SIDER_TOGGLE_STYLE}
                    onClick={toggleSider}
                />
            </Hint>
        </MySider>
    );
});

const ProgressContainer = styled.div`
    max-width: 800px;
    margin: 0 auto;
    width: 100%;
    position: relative;
    padding: 0px;
    display: flex;
    justify-content: center;
`;

const ButtonRow = styled.div`
    width: 100%;
    max-width: 200px;
    display: flex;
    justify-content: space-around;
    font-size: 32px;
    margin: 0 auto 22px auto;
    color: var(--pl-text);

    i {
        transition: transform 0.2s;
    }

    i:hover {
        transform: scale(1.2);
    }
`;

const MoreInfo = styled.div`
    margin: 10px auto;
    /* The treemap and word cloud are fixed at 800px, narrower than the 850px
       timer column, so the block needs a cap for the auto margins to center
       it. This also keeps the h2 headings aligned with the charts' left edge.
       Below 800px the block collapses to the column width as before. */
    max-width: 800px;
`;

const ThemeToggleRow = styled.div<{ $compact: boolean }>`
    /* The bulb sits halfway between the circle and the board selector:
       symmetric padding around it, and the selector below no longer contributes
       a top margin (adjacent margins collapse, so the old 0.6em/2em pair put
       the bulb much closer to the circle than to the selector). The padding
       keeps the total band height and therefore every element below unchanged. */
    display: flex;
    align-items: center;
    justify-content: center;
    padding: ${({ $compact }) => ($compact ? '0.6em 0' : '1.3em 0')};
    text-align: center;
    line-height: 1;
`;

const ThemeToggle = styled(Icon)`
    font-size: 18px;
    color: var(--pl-text-secondary);
    cursor: pointer;
    transition:
        color 0.2s,
        transform 0.2s;

    &:hover {
        color: var(--pl-primary);
        transform: scale(1.15);
    }
`;

export interface Props extends ThisActionTypes, KanbanActionTypes, RootState, BoardActionTypes {}

function to2digits(num: number) {
    if (num < 10) {
        return `0${num}`;
    }

    return num;
}

function _joinDict<T>(maps: { [key: string]: T }[]): { [key: string]: T } {
    const dict: { [key: string]: T } = {};
    for (const d of maps) {
        for (const key in d) {
            dict[key] = d[key];
        }
    }

    return dict;
}

interface State {
    leftTime: string;
    /**
     * How far the main dial has filled, in percent, **snapped to
     * `ringProgress`'s step grid** -- not the exact percentage. Committed only
     * when one of the 60 steps is crossed (see `sessionState.ts`), which is
     * what makes the circle turn faster on a short session instead of
     * stepping once a minute.
     * The mini strip's 18 detents read this same value, so they cross their
     * 5.56% thresholds on a step rather than between two of them.
     *
     * Never use it to tell "a session exists": a session that has not finished
     * its first step still reads 0 (see `hasSession`).
     */
    percent: number;
    /**
     * Whole remaining seconds of the live countdown (`countdownSeconds` in
     * `updateLeftTime`). Committed every tick (unlike `percent`, which only
     * moves when a step is crossed) so the mini second hand steps once per
     * second. While paused `updateLeftTime` returns early, freezing the value
     * -- and the hand -- at the paused detent. `undefined` while idle -- the
     * hand hides then.
     */
    secondsLeft?: number;
    showSider: boolean;
    more: boolean;
    pomodorosToday: PomodoroRecord[];
    pomodoroNum: number;
    focusStartWarning?: FocusStartWarning;
    /** Board explicitly selected by the current start request, if any. */
    focusStartWarningBoardId?: string;
    /** Reflects the "Don't remind me again" check box of the warning dialog. */
    focusStartWarningDontRemind: boolean;
    /**
     * A descendant threw while rendering and the page is replaced by
     * `renderFallback`. Never cleared by anything but the Retry button.
     */
    hasError: boolean;
}

class Timer extends Component<Props, State> {
    /**
     * The pending countdown tick. One shot, re-armed from the time the previous
     * one finished (see `nextTickDelay`), so a late tick cannot shift the flip
     * that follows it.
     */
    private tickTimer?: ReturnType<typeof setTimeout>;
    /** The target whose end has already been reported (see `updateLeftTime`). */
    private reportedEnd?: number;
    monitor?: Monitor;
    /**
     * What to start automatically once the ending mask is confirmed. The
     * mask's own "Start" button queues the cycle's next session (`onStart`);
     * the tray items and F5 queue the session they name instead. Always
     * consumed (and cleared) by `onSessionConfirmed` once the record is in.
     */
    private nextSessionStarter?: () => void;
    mainDiv: React.RefObject<HTMLDivElement | null>;
    extendedTimeInMinute: number;
    efficiencyAnalyser: EfficiencyAnalyser;
    private stagedSession?: PomodoroRecord;
    selfRef: React.RefObject<HTMLDivElement | null> = React.createRef<HTMLDivElement>();
    private componentGone = false;
    /**
     * `todayStart()` of the day the cached `pomodorosToday` came from, set by
     * a successful load. `onStart` compares it and reloads after midnight; 0
     * means "never loaded", so a start before the first load resolves looks
     * again instead of trusting the empty initial list.
     */
    private lastReloadDay = 0;
    /**
     * The open "no board / no cards" confirmation, if any. A new start request
     * destroys the previous dialog instead of stacking another one on top.
     */
    private focusStartWarningModal?: ReturnType<typeof feedback.confirm>;
    /** The open "stop this session?" confirmation, if any. */
    private stopWarningModal?: ReturnType<typeof feedback.confirm>;
    /** Reflects the "Don't remind me again" box of the stop dialog. */
    private stopWarningDontRemind = false;
    /** Unsubscribe function returned by the preload tray-event bridge. */
    private unsubscribeTrayAction?: () => void;
    /**
     * What the running-state tray icon currently shows: the two character
     * minute and the progress (0..1) committed to it.
     *
     * `paintTray` records them, `updateLeftTime` compares against them instead
     * of against the previous tick, and pause/resume repaint FROM them -- the
     * published `state.percent` is snapped to the ring's step grid and can sit
     * a fraction of a percent away from the wedge, so painting a paused icon
     * from it would make the wedge jump backwards by up to one step.
     */
    private paintedTrayMinutes = '';
    private paintedTrayProgress = 0;
    /** Last hover text sent to the tray, so only real changes cross IPC. */
    private paintedTrayTooltip = '';
    /** Unsubscribe for the "window is about to be closed" announcement. */
    private unsubscribeHideIntent?: () => void;

    /** Main process refused a quit because a finished session is unconfirmed. */
    private unsubscribeQuitBlocked?: () => void;
    /** The "your sound cannot be played" toast is shown once per run. */
    private soundFailureShown = false;

    constructor(props: Props) {
        super(props);
        this.state = {
            leftTime: '',
            percent: 0,
            more: false,
            pomodorosToday: [],
            pomodoroNum: 0,
            showSider: true,
            focusStartWarningDontRemind: false,
            hasError: false,
        };
        this.mainDiv = React.createRef<HTMLDivElement>();
        this.extendedTimeInMinute = 0;
        this.efficiencyAnalyser = new EfficiencyAnalyser([]);
    }

    onResize = () => {
        if (!this.selfRef.current) {
            return;
        }

        if (this.selfRef.current.clientWidth < 700) {
            if (this.state.showSider) {
                this.setState({ showSider: false });
            }
        }
    };

    componentDidMount(): void {
        this.efficiencyAnalyser = new EfficiencyAnalyser(this.props.timer.distractingList);
        this.unsubscribeTrayAction = window.api.onTrayAction(this.onTrayAction);
        // Closing the window drops the stats panel *before* the window hides,
        // so the frame the system keeps for the next restore has no charts in
        // it. See `windowHideIntent.ts`.
        this.unsubscribeHideIntent = subscribeWindowHideIntent(this.closeStatsPanel);
        this.unsubscribeQuitBlocked = window.api.onWindowQuitBlocked(this.onQuitBlocked);
        // The staged record only reaches SQLite on confirmation, so the main
        // process has to refuse a quit while the ending mask is up.
        this.syncUnconfirmedSession(this.props.timer.sessionEnding);
        this.updateLeftTime();
        this.selfRef.current!.addEventListener('resize', this.onResize);
        this.props.setTimerManager({
            pause: this.onPause,
            start: this.startFocusing,
        });
        this.reloadTodaySessions();

        this.addMenuItems();
        this.syncTrayTooltip();
    }

    /**
     * Reads today's sessions from the database.
     *
     * Called on mount and whenever `sessionReloadToken` changes, which is how an
     * import or a full delete refreshes this page: it stays mounted across tab
     * switches, so waiting for a mount would leave the old list on screen.
     */
    private reloadTodaySessions(): void {
        // Captured before the query: if it resolves after midnight, recording
        // the *new* day would make this list look current, and the next start
        // would skip the reload it needs. The requested day is the honest one.
        const day = todayStart();
        getTodaySessions()
            .then((finishedSessions) => {
                // 组件可能已在查询完成前卸载，此时不再更新状态
                if (this.componentGone) {
                    return;
                }

                this.lastReloadDay = day;
                finishedSessions.sort((a, b) => a.startTime - b.startTime);
                this.setState({
                    pomodorosToday: finishedSessions,
                    pomodoroNum: finishedSessions.length,
                });
            })
            .catch((err) => {
                // Leave the day unconsumed so the next start retries. This can
                // fail on the post-midnight reload while the list is still
                // yesterday's; recording the current day here would make the
                // staleness check believe that list is fresh.
                this.lastReloadDay = 0;
                // The timer page still works without the list, so a failed query
                // is logged instead of surfacing as an unhandled rejection.
                console.error('[Timer] failed to load today sessions', err);
            });
    }

    shouldComponentUpdate(
        nextProps: Readonly<Props>,
        nextState: Readonly<State>,
        _nextContext: any
    ): boolean {
        if (!isShallowEqual(this.state, nextState)) {
            return true;
        }

        if (nextProps.kanban.boards !== this.props.kanban.boards) {
            return true;
        }

        const next = nextProps.timer;
        const _this = this.props.timer;
        return !isShallowEqualByKeys(next, _this, uiStateNames);
    }

    /**
     * Handles a tray click sent back by the main process. The menu entry itself
     * only carries a `TrayActionKey`; functions cannot cross the IPC boundary.
     */
    onTrayAction = (key: TrayActionKey): void => {
        switch (key) {
            case 'startFocusing':
                // While the ending mask is up, first dismiss the mask and then
                // start exactly what this label names — not the cycle's next
                // session. Starting (or resuming the expired timer) before the
                // mask is confirmed would corrupt the staged session; see
                // `confirmMaskAndStart`.
                if (this.props.timer.sessionEnding) {
                    this.confirmMaskAndStart(true);
                    return;
                }

                // The label names the session, so the named session wins (or
                // the request is refused out loud); see `startNamedSession` for
                // the whole decision table.
                this.startNamedSession(true);
                return;
            case 'startBreak':
                if (this.props.timer.sessionEnding) {
                    this.confirmMaskAndStart(false);
                    return;
                }

                this.startNamedSession(false);
                return;
            // One handler for both labels: it pauses while the session runs and
            // resumes it while it is paused, exactly like the page's play button.
            case 'pauseOrContinue':
                this.onPauseResumeOrStart();
                return;
            // The page's Finish button, as a menu entry: end the session now and
            // keep what it recorded.
            case 'finish':
                this.onFinishButtonClick();
                return;
            case 'stop':
                this.requestStop();
                return;
        }
    };

    /**
     * (Re)builds the tray menu for the current state.
     *
     * The menu is state dependent -- `Pause` becomes `Continue`, and the entries
     * a session owns are greyed while it runs (the matrix lives in
     * `sessionState.trayMenuItems`) -- so this runs again whenever that state
     * changes, see `componentDidUpdate`. Main builds the native menu from these
     * serializable entries and sends the chosen key back to `onTrayAction`, so
     * the tray cannot drift away from the page.
     */
    addMenuItems(): void {
        window.api.setTrayMenu(trayMenuItems(this.props.timer));
    }

    /**
     * Pushes the tray hover text whenever it actually changes: on state
     * transitions, on a language switch, and when the displayed minute flips.
     * `componentDidUpdate` runs on every countdown re-render, so the comparison
     * here keeps that from sending one IPC message per second.
     */
    private syncTrayTooltip = () => {
        const tooltip = trayTooltip(this.props.timer, Date.now(), timeScale(), LONG_BREAK_INTERVAL);
        if (tooltip === this.paintedTrayTooltip) {
            return;
        }

        this.paintedTrayTooltip = tooltip;
        window.api.setTrayTooltip(tooltip);
    };

    componentDidUpdate(prevProps: Props): void {
        if (
            this.stopWarningModal &&
            (!hasSession(this.props.timer) || this.props.timer.sessionEnding)
        ) {
            // The session it asked about is gone (it ended by itself):
            // answering now would stop whatever the automatic continuation
            // started next.
            this.stopWarningModal.destroy();
            this.stopWarningModal = undefined;
            this.stopWarningDontRemind = false;
        }

        if (prevProps.timer.sessionEnding !== this.props.timer.sessionEnding) {
            this.syncUnconfirmedSession(this.props.timer.sessionEnding);
        }

        // The tray menu says which actions are available, so it has to be
        // rebuilt when that changes. Only the fields `trayMenuItems` reads are
        // compared: rebuilding on anything else would call into the main
        // process twice a second for nothing.
        // `language` is included because `trayMenuItems` reads the labels
        // through `t()`: a switch has to rebuild the menu in the new language.
        const trayStateKeys = [
            'isRunning',
            'isFocusing',
            'targetTime',
            'sessionEnding',
            // The Finish entry names the minimum it enforces.
            'focusDuration',
            'sessionDuration',
            'minFinishDuration',
            'language',
        ];
        if (!isShallowEqualByKeys(prevProps.timer, this.props.timer, trayStateKeys)) {
            this.addMenuItems();
        }
        this.syncTrayTooltip();

        // The focusing board (`timer.boardId`) can be deleted on the kanban
        // page while it is still selected here. Deleting a board only removes
        // it from `kanban.boards`, so the selection would keep pointing at a
        // board that no longer exists (a dangling entry in `FocusSelector` and
        // a focus target that can never be resolved). Clear it as soon as the
        // referenced board disappears.
        //
        // The same applies to a board the user just hid: FocusSelector no
        // longer offers it, so keeping it selected would leave the Timer
        // crediting a board that is no longer visible there.
        const { boardId } = this.props.timer;
        const focusedBoard = boardId === undefined ? undefined : this.props.kanban.boards[boardId];
        if (boardId !== undefined && (focusedBoard === undefined || focusedBoard.hidden)) {
            this.props.setBoardId(undefined);
        }

        // An import or a full delete changed the sessions underneath the page.
        if (prevProps.timer.sessionReloadToken !== this.props.timer.sessionReloadToken) {
            this.reloadTodaySessions();
        }

        // Leaving the normal window closes the "today's statistics" panel.
        // Compact clips the charts (370px of content against 800px wide ones),
        // the mini strip does not render the page body at all, and the tray is
        // not being looked at -- there the treemap and the word cloud are memory
        // nothing will read. A tray entry releases them right away instead of
        // waiting for the page-unload grace, which pays off the most here: the
        // Timer page itself never unmounts (see `pageUnload.ts`).
        const previousMode = deriveWindowMode(prevProps.timer);
        const mode = deriveWindowMode(this.props.timer);
        if (mode !== previousMode && mode !== 'normal') {
            this.closeStatsPanel();
        }
    }

    /**
     * Drops the "today's statistics" panel, if it is open.
     *
     * Called from two places: the mode change above, and `requestClose` (the
     * caption button / `Alt+F4` path), which runs BEFORE the window hides so
     * this re-render is painted into the frame the system keeps for the next
     * restore (see `windowHideIntent.ts`).
     */
    private closeStatsPanel = () => {
        if (this.state.more) {
            this.setState({ more: false });
        }
    };

    componentWillUnmount(): void {
        this.componentGone = true;
        this.unsubscribeTrayAction?.();
        this.unsubscribeTrayAction = undefined;
        this.unsubscribeHideIntent?.();
        this.unsubscribeHideIntent = undefined;
        this.unsubscribeQuitBlocked?.();
        this.unsubscribeQuitBlocked = undefined;
        // Nothing is left to confirm once this page is gone; not clearing the
        // flag would leave every later quit refused.
        this.syncUnconfirmedSession(false);
        if (this.monitor) {
            // A staged session (ending mask still up) has already snapshotted
            // the record -- and a click on the mask may be pending its
            // debounced save, which references the screenshots on disk. Only
            // delete the files when nothing references them any more.
            if (this.stagedSession) {
                this.monitor.stop();
                this.monitor.clear();
            } else {
                this.monitor.discard();
            }
        }

        if (this.tickTimer !== undefined) {
            clearTimeout(this.tickTimer);
        }

        this.selfRef.current?.removeEventListener('resize', this.onResize);
    }

    /**
     * Arms the next countdown tick, replacing whatever was pending.
     *
     * Clearing first matters: `updateLeftTime` is also invoked directly from
     * `requestAnimationFrame` after a start, resume or extension, and that
     * frame has to take over the schedule instead of letting a stale tick fire
     * on top of it.
     */
    private scheduleTick(delayMs: number) {
        if (this.tickTimer !== undefined) {
            clearTimeout(this.tickTimer);
        }

        this.tickTimer = setTimeout(this.updateLeftTime, delayMs);
    }

    updateLeftTime = () => {
        // A frame queued by a start/resume/extension can still arrive after
        // this page is gone; re-arming from here would leave a timer chain no
        // unmount path can clear.
        if (this.componentGone) {
            return;
        }

        const { targetTime, isRunning } = this.props.timer;
        if (!isRunning || !targetTime) {
            this.scheduleTick(IDLE_TICK_MS);
            return;
        }

        // `targetTime` counts down in wall time, compressed outside production
        // (see the time scale contract in `config.ts`); the display speaks
        // nominal time, so every reading goes through the pure helpers in
        // `sessionState.ts` with the active scale.
        const scale = timeScale();
        const now = new Date().getTime();
        const timeSpan = targetTime - now;
        const sec = countdownSeconds(timeSpan, scale);
        if (sec < 0) {
            // The chain must not die here: the idle beat also covers the ending
            // mask, which keeps the target while it waits for confirmation.
            this.scheduleTick(IDLE_TICK_MS);
            // One end per session. Another tick can land before the store has
            // flipped `isRunning` (props lag by a render), and ending the same
            // target twice would stage the record and chime twice. A failed end
            // clears the marker, so the next idle beat retries it.
            if (this.reportedEnd !== targetTime) {
                this.reportedEnd = targetTime;
                this.onDone().catch((err) => {
                    this.reportedEnd = undefined;
                    console.error(err);
                });
            }
            return;
        }

        const leftTime = `${to2digits(Math.floor(sec / 60))}:${to2digits(sec % 60)}`;
        const totalSeconds = this.currentSessionDuration() + this.extendedTimeInMinute * 60;
        const percent = progressPercent(timeSpan, scale, totalSeconds);
        // Both dials move in fixed steps rather than on the exact percentage:
        // the ring so a short session turns proportionally faster than a long
        // one (`ringProgress`), the tray so a 16px icon never wastes a repaint
        // on a sub-pixel move (`trayProgress`). The minute still triggers a
        // tray repaint of its own: the text changes every 60s regardless of
        // where the step boundary falls.
        const progress = trayProgress(percent, totalSeconds, scale);
        const minutes = leftTime.slice(0, 2);
        if (minutes !== this.paintedTrayMinutes || progress !== this.paintedTrayProgress) {
            this.paintTray(minutes, progress, false);
        }
        // Compare against the committed value, not against this tick's exact
        // percentage: `state.percent` already IS the snapped value, so the
        // comparison is "did the step change".
        const ring = ringProgress(percent);
        if (ring !== this.state.percent) {
            this.setState({ percent: ring });
        }

        if (leftTime !== this.state.leftTime) {
            this.setState({ leftTime });
        }

        // Whole-second remainder for the mini second hand. Committed on every
        // tick (unlike `percent`, which only moves when a step is crossed) so
        // the hand steps once per second. While paused `updateLeftTime`
        // returns early, freezing the value -- and the hand -- at the paused
        // detent.
        if (sec !== this.state.secondsLeft) {
            this.setState({ secondsLeft: sec });
        }

        // Re-armed from the time the work above actually finished (the tick's
        // own lateness is not carried forward), so the next flip still lands on
        // its boundary instead of drifting a little later every second.
        this.scheduleTick(nextTickDelay(new Date().getTime(), targetTime, scale));
    };

    /**
     * Paints the running/paused tray dial and remembers what it shows.
     *
     * The single place the tray icon is drawn from a session, so the values
     * `updateLeftTime` compares against and the ones pause/resume repaint are
     * always the pair that actually reached the main process.
     */
    private paintTray(minutes: string, progress: number, isPause: boolean) {
        this.paintedTrayMinutes = minutes;
        this.paintedTrayProgress = progress;
        setTrayImageWithMadeIcon(minutes, progress, this.props.timer.isFocusing, isPause).catch(
            console.error
        );
    }

    onPauseResumeOrStart = () => {
        if (this.props.timer.isRunning) {
            this.onPause();
        } else {
            this.startOrResume();
        }
    };

    startFocusing = async (boardId?: string) => {
        // The ending mask owns this transition while it is up: it records the
        // finished session and flips the mode itself, and a session started now
        // would either be killed by `timerFinished` on confirmation or resume the
        // expired timer (double prompt). Switching to the Kanban page is blocked
        // while the mask is up (see `AppTitleBar`), so this is the second line of
        // defence rather than a user facing refusal.
        if (this.props.timer.sessionEnding) {
            return;
        }

        if (boardId !== undefined && this.props.timer.boardId !== boardId) {
            // Kanban dispatches SET_BOARD_ID before invoking this manager, but
            // the connected Timer props can still contain the previous value
            // until React processes the store update. Keep the request
            // explicit and apply the selection here as a safeguard.
            this.props.setBoardId(boardId);
        }

        if (this.props.timer.isRunning) {
            if (this.props.timer.isFocusing) {
                return;
            }

            this.onStop();
            // Let the onStop dispatch reach `props` through react-redux in a
            // macrotask. See `nextMacroTask` for why this cannot be a timer
            // (throttled to one wakeup per minute once the page has been
            // hidden for five minutes) or an animation frame (never arrives
            // while the window is occluded).
            await nextMacroTask();
        }

        if (!this.props.timer.isFocusing) {
            // A board's own "Start Focusing" makes the session it names win,
            // paused break included, and a switch drops whatever it replaces
            // (the running case above was cleared already). Going through the
            // guarded `switchMode` used to toast and then leave the `waitUntil`
            // below to time out, so the board was never focused on at all.
            this.performModeSwitch();
            await waitUntil(() => this.props.timer.isFocusing);
        }

        this.startOrResume(boardId);
    };

    startOrResume = (boardId?: string) => {
        if (this.props.timer.isRunning) {
            return;
        }

        if (this.props.timer.targetTime == null) {
            return this.onStart(boardId);
        }

        this.onResume();
    };

    private onResume() {
        this.props.continueTimer();
        this.paintTray(this.paintedTrayMinutes, this.paintedTrayProgress, false);
        // The chain idles while paused; pick the countdown up on the next frame
        // (same reason as the start paths: the dispatch has to reach `props`
        // first, so the tick can see the re-anchored `targetTime`).
        requestAnimationFrame(this.updateLeftTime);
        // Breaks never record the desktop (see `startResting`), so resuming
        // one must not conjure a Monitor: the old fallback below created and
        // STARTED one on every break resume, recording the break -- and the
        // whole ending-mask wait after it (the rest branch of `onDone` never
        // stops the monitor) -- into a record that is discarded anyway. Only
        // a focus session owns a monitor; if it is missing there (should not
        // happen), start it the same way as before.
        if (!this.props.timer.isFocusing) {
            return;
        }

        if (this.monitor) {
            this.monitor.resume();
        } else {
            this.monitor = new Monitor(() => {}, 1000, this.props.timer.screenShotInterval);
            this.monitor.start();
        }
    }

    onPause = () => {
        this.props.pauseTimer();
        // Same values as the running icon, plus the pause badge: `state.percent`
        // moves in ring steps, so painting from it would move the wedge
        // (almost one 3.3% step of the 30 step tray dial) backwards on pause.
        this.paintTray(this.paintedTrayMinutes, this.paintedTrayProgress, true);
        if (this.monitor) {
            this.monitor.stop();
        }
    };

    /**
     * `acknowledged` is set by the automatic continuation (`onDone`): nobody
     * is in front of a dialog in the mini strip or the tray, so the "no
     * board / no card" warning is skipped and the session simply starts.
     */
    onStart = (boardId?: string, acknowledged = false) => {
        // `pomodorosToday` is cached: confirmation appends to the array instead
        // of re-querying (`onSessionConfirmed`), so a session started after
        // midnight would keep piling yesterday's dots onto this list until the
        // app restarts. Reload only when the day actually changed -- both start
        // paths (focus and break) go through here.
        if (todayStart() !== this.lastReloadDay) {
            this.reloadTodaySessions();
        }

        if (!this.props.timer.isFocusing) {
            return this.startResting();
        }

        // Warn once before a fresh focus session when there is no board to
        // link it to, or the selected board's "In Progress" list is empty.
        return this.startFocusingSession(acknowledged, boardId);
    };

    /**
     * Paint the running-state tray icon the moment a session starts.
     *
     * `updateLeftTime` repaints only when the displayed minute or the progress
     * step changes, and a session starts at step 0 of its own duration -- the
     * idle reset before it left the app icon, so nothing would repaint until
     * the first tick (half a second later, where a "25:00" start could
     * otherwise sit on the previous icon). `onPause`/`onResume` already repaint
     * explicitly on their transitions; this is the same pattern for the start
     * transition, called from both start paths.
     */
    private paintTrayRunning = () => {
        this.paintTray(this.defaultLeftTime().slice(0, 2), 0, false);
    };

    private startResting = () => {
        this.props.startTimer();
        this.paintTrayRunning();
        requestAnimationFrame(this.updateLeftTime);
    };

    private startFocusingSession = (acknowledged: boolean, boardId?: string) => {
        if (this.props.timer.isRunning || this.props.timer.targetTime != null) {
            return;
        }

        if (!acknowledged) {
            // Warn only while the user still wants to be reminded.
            // Prefer the board explicitly selected by a Kanban start
            // request. The Redux-connected props may not have received
            // SET_BOARD_ID yet when this method is called.
            const focusBoardId = boardId !== undefined ? boardId : this.props.timer.boardId;
            const warning = getFocusStartWarningIfEnabled(
                this.props.timer.warnBeforeFocusStart,
                focusBoardId,
                this.props.kanban.boards,
                this.props.kanban.lists,
                this.props.kanban.cards
            );
            if (warning) {
                // Ask through the feedback layer's blocking dialog so the other
                // decisions of the app look and behave the same way. Keep the
                // request's board as well: the user may confirm before the
                // connected Timer has rendered the SET_BOARD_ID update.
                this.showFocusStartWarning(warning, focusBoardId);
                return;
            }
        }

        this.setState({
            focusStartWarning: undefined,
            focusStartWarningBoardId: undefined,
            focusStartWarningDontRemind: false,
        });
        this.monitor = new Monitor(() => {}, 1000, this.props.timer.screenShotInterval);
        this.monitor.start();

        this.props.startTimer();
        this.paintTrayRunning();
        requestAnimationFrame(this.updateLeftTime);
    };

    private confirmFocusStart = () => {
        this.applyDontRemindSetting();
        this.startFocusingSession(true, this.state.focusStartWarningBoardId);
    };

    private cancelFocusStart = () => {
        this.applyDontRemindSetting();
        this.setState({
            focusStartWarning: undefined,
            focusStartWarningBoardId: undefined,
            focusStartWarningDontRemind: false,
        });
    };

    /**
     * Asks whether a fresh focus session should start although it cannot be
     * linked to a board / to any In Progress card.
     *
     * The dialog comes from the feedback layer, so this decision looks and
     * behaves like every other one in the app: centered, masked, Escape or the
     * cross cancels. The "Don't remind me again" box is answered through
     * `state`, which both `confirmFocusStart` and `cancelFocusStart` read.
     */
    private showFocusStartWarning = (warning: FocusStartWarning, boardId?: string) => {
        if (this.focusStartWarningModal) {
            // A newer request wins: replace the pending dialog instead of
            // stacking a second one on top of it.
            this.focusStartWarningModal.destroy();
        }

        this.setState({
            focusStartWarning: warning,
            focusStartWarningBoardId: boardId,
            focusStartWarningDontRemind: false,
        });
        this.focusStartWarningModal = feedback.confirm({
            kind: 'warning',
            title: t(warning.titleKey),
            content: t(warning.contentKey),
            checkbox: {
                label: t('timer.warning.dontRemindAgain'),
                checked: false,
                onChange: this.onToggleDontRemind,
            },
            okText: t('common.ok'),
            cancelText: t('common.cancel'),
            onOk: this.confirmFocusStart,
            onCancel: this.cancelFocusStart,
        });
    };

    private onToggleDontRemind = (checked: boolean) => {
        this.setState({ focusStartWarningDontRemind: checked });
    };

    /**
     * Persist the "Don't remind me again" check box. It is honoured both when
     * the user starts the session anyway and when the start is cancelled.
     */
    private applyDontRemindSetting = () => {
        if (this.state.focusStartWarningDontRemind && this.props.timer.warnBeforeFocusStart) {
            this.props.setWarnBeforeFocusStart(false);
        }
    };

    private getDuration = (isFocusing?: boolean) => {
        if (isFocusing === undefined) {
            // tslint:disable-next-line:no-parameter-reassignment
            isFocusing = this.props.timer.isFocusing;
        }

        const isLongBreak = this.props.timer.iBreak % LONG_BREAK_INTERVAL === 0;
        return isFocusing
            ? this.props.timer.focusDuration
            : isLongBreak
              ? this.props.timer.longBreakDuration
              : this.props.timer.restDuration;
    };

    private defaultLeftTime = (isFocusing?: boolean) => {
        return `${to2digits(this.getDuration(isFocusing) / 60)}:00`;
    };

    /**
     * The nominal duration of the session currently on the clock.
     *
     * The settings page can change a duration while a session is already
     * running, but `startTimer` anchored `targetTime` to the value configured
     * at that moment. Progress, elapsed time, the Finish guard and the saved
     * record all belong to that session and must read its snapshot; the live
     * setting only applies to the next session. Falls back to the live setting
     * for states built without a snapshot.
     */
    private currentSessionDuration = () => {
        return this.props.timer.sessionDuration ?? this.getDuration();
    };

    /**
     * Reset the display only: default left time, zero progress, tray icon. The
     * session itself is untouched -- `onPause` keeps it, `onStop` discards it.
     *
     * `tray` decides which icon the reset leaves behind: `idle` (the app icon,
     * for Stop / mode switch), `keep` (leave the current icon alone -- the
     * automatic continuation repaints it as soon as the next session starts,
     * and an idle icon in between would race that paint over IPC) or the
     * confirming disc (session ended, waiting for confirm -- session disc +
     * fruit, mirroring MiniLogger, never the app icon). It exists because
     * `onDone` resets the countdown display AND must leave the confirming
     * icon; calling the idle reset first and then overwriting would race the
     * two async `makeIcon` loads over IPC.
     */
    private resetStat = (
        tray: 'idle' | 'keep' | { confirming: boolean; isFocusing: boolean } = 'idle'
    ) => {
        if (tray === 'idle') {
            setTrayImageWithMadeIcon(undefined).catch(console.error);
        } else if (tray !== 'keep') {
            setTrayImageWithMadeIcon(undefined, undefined, tray.isFocusing, false, true).catch(
                console.error
            );
        }
        this.setState((_, props) => ({
            leftTime: this.defaultLeftTime(props.timer.isFocusing),
            percent: 0,
            // Idle has no countdown, so the mini second hand hides too (it only
            // renders from a defined `secondsLeft`).
            secondsLeft: undefined,
        }));
    };

    /**
     * Discard the current session: stop the timer, drop what the monitor
     * collected for it (including its screenshot files, which nothing
     * references any more) and reset the display. The user-facing Stop entries
     * reach this through `requestStop`, which may ask first; internal switches
     * call it directly. Pausing is `onPause`.
     */
    onStop = () => {
        this.props.stopTimer();
        if (this.monitor) {
            this.monitor.discard();
        }

        this.resetStat();
        this.extendedTimeInMinute = 0;
    };

    /**
     * The user-facing Stop entry: the page button, the mini strip and the tray
     * menu. Stopping throws the session away (see `onStop`), so a click that
     * would discard a live focus session asks first while `warnBeforeStop` is
     * on. `onStop` itself stays unguarded -- the internal switches that
     * discard a session (a board's "Start Focusing" replacing a running break)
     * must not stop and ask.
     *
     * Breaks never ask: stopping one loses no recorded time.
     */
    private requestStop = () => {
        if (
            !hasSession(this.props.timer) ||
            !this.props.timer.isFocusing ||
            !this.props.timer.warnBeforeStop
        ) {
            this.onStop();
            return;
        }

        if (this.stopWarningModal) {
            // Already asking; a second click must not stack another dialog.
            return;
        }

        this.stopWarningDontRemind = false;
        this.stopWarningModal = feedback.confirm({
            kind: 'warning',
            title: t('timer.warning.stopTitle'),
            content: t('timer.warning.stopContent'),
            checkbox: {
                label: t('timer.warning.dontRemindAgain'),
                checked: false,
                onChange: this.onToggleStopDontRemind,
            },
            okText: t('timer.controls.stop'),
            cancelText: t('common.cancel'),
            onOk: this.confirmStop,
            onCancel: this.cancelStop,
        });
    };

    private onToggleStopDontRemind = (checked: boolean) => {
        this.stopWarningDontRemind = checked;
    };

    private confirmStop = () => {
        this.stopWarningModal = undefined;
        this.applyStopDontRemindSetting();
        this.onStop();
    };

    private cancelStop = () => {
        this.stopWarningModal = undefined;
        this.applyStopDontRemindSetting();
    };

    /**
     * Persist the "Don't remind me again" check box. Honoured whether the user
     * stops the session anyway or keeps it running.
     */
    private applyStopDontRemindSetting = () => {
        if (this.stopWarningDontRemind && this.props.timer.warnBeforeStop) {
            this.props.setWarnBeforeStop(false);
        }
    };

    onDone = async (shouldRemind: boolean = true, isRotten?: boolean) => {
        if (this.props.timer.isFocusing) {
            await this.onFocusingSessionDone(shouldRemind, isRotten);
        } else if (shouldRemind && this.props.timer.desktopNotification) {
            window.api.notify(
                t('timer.notify.restEndedTitle'),
                t('timer.notify.completedToday', this.state.pomodoroNum)
            );
        }

        // The mode is still the one that just ended here (`timerFinished` only
        // runs on confirmation), which is exactly what selects the switch: a
        // finished focus session hands over to a break and vice versa.
        const autoNext = this.props.timer.isFocusing
            ? this.props.timer.autoStartBreak
            : this.props.timer.autoStartWork;

        if (autoNext) {
            // Automatic continuation: no ending mask, no click in any window
            // mode. The record is still confirmed through the same path the
            // mask uses (`onMaskClick` -> `onSessionConfirmed`), so the session
            // reaches SQLite before the next one starts. Without a card pick it
            // falls back to the board's first In Progress card, exactly like
            // the tray and F5.
            this.props.pauseTimer();
            // `keep`: the next session's `paintTrayRunning` is about to draw
            // the running icon; drawing the idle app icon here first would
            // race it over the async `makeIcon` IPC.
            this.resetStat('keep');
            if (shouldRemind) {
                // Unlike the ending mask below, there is nothing to confirm
                // here: pulling the window forward every 5 or 25 minutes would
                // steal focus from whatever the user moved on to (a minimized
                // window restores, a background one jumps to the front, and the
                // taskbar button flashes each time). Only the explicit "open
                // the window when a session ends" setting may do it.
                if (this.props.timer.openWindowOnSessionEnd) {
                    this.focusOnCurrentWindow(true);
                }
                // One chime: the second one is scheduled a minute later, when
                // the next session is already running -- the ending mask is not
                // up any more, so `remindUserTimeout` would not play it.
                const reminder = reminderSound(this.props.timer, LONG_BREAK_INTERVAL);
                if (reminder !== undefined) {
                    playSound(reminder.path, reminder.volume).catch(() => {
                        this.reportSoundFailure(reminder.path, reminder.volume);
                    });
                }
            }
            // `acknowledged`: nobody is in front of the "no board" warning in
            // the mini strip or the tray, and it would hold up the session the
            // switch promised to start.
            this.nextSessionStarter = () => this.onStart(undefined, true);
            this.onMaskClick();
            // The mask's 50ms debounce exists to swallow a double click on a
            // button nobody clicked here. Flushing runs the confirmation in
            // this task, which matters in the tray: a page hidden for five
            // minutes has its DOM timers throttled to one wakeup per minute,
            // and the automatic break would otherwise hang for up to a minute.
            this.onSessionConfirmed.flush();
            return;
        }

        // The mask is app-wide state (see `TimerState.sessionEnding`): while the
        // finished session waits for its confirmation, the pages must not be
        // switched either, so this cannot live in the component.
        this.props.setSessionEnding(true);
        this.props.pauseTimer();
        // The mask mounts in the app-level layer (see `SESSION_MASK_LAYER_ID`),
        // so it is visible wherever the user is. That makes this page switch a
        // preference rather than a requirement -- and skipping it is what keeps
        // an open board/card editor and a drag in progress intact.
        if (this.props.timer.returnToTimerOnSessionEnd) {
            this.props.changeAppTab('timer');
        }
        // Leave the confirming disc (session color + fruit) on the tray, not
        // the app icon -- mirroring MiniLogger's confirming dial. `isFocusing`
        // is still the session that just ended here: `timerFinished` (which
        // flips it) only runs on confirm.
        this.resetStat({ confirming: true, isFocusing: this.props.timer.isFocusing });
        if (shouldRemind) {
            // A window in the tray stays there unless the user asked to be
            // brought back (the setting is off by default). With it on this is
            // exactly the tray's "Open" entry: the window returns in the shape
            // it was closed with, and the main process also has to be told the
            // reveal is intended, or its tray guard would refuse it.
            if (!this.props.timer.inTray || this.props.timer.openWindowOnSessionEnd) {
                this.focusOnCurrentWindow(this.props.timer.openWindowOnSessionEnd);
            }
            this.remindUserTimeout(0);
            this.remindUserTimeout(60 * 1000);
        }
    };

    private onFocusingSessionDone = async (shouldRemind = true, isRotten = false) => {
        if (!this.monitor) {
            throw new Error('No monitor');
        }

        if (shouldRemind && this.props.timer.desktopNotification) {
            window.api.notify(
                t('timer.notify.focusEndedTitle'),
                t('timer.notify.completedToday', this.state.pomodoroNum + 1)
            );
        }

        const thisSession = this.monitor.sessionData;
        if (!isRotten) {
            thisSession.spentTimeInHour = this.currentSessionDuration() / 3600;
        } else {
            const elapsedTimeInSec = this.getElapsedTimeInSecond();
            thisSession.spentTimeInHour = elapsedTimeInSec / 3600;
            thisSession.isRotten = true;
        }

        this.stagedSession = thisSession;

        // The monitor recorded wall time, but the session ran on the
        // compressed dev clock: scale the per-app times back to nominal so
        // they agree with `spentTimeInHour` (which counts the nominal
        // duration). A no-op in production.
        const scale = timeScale();
        if (scale > 1) {
            for (const app in this.stagedSession.apps) {
                this.stagedSession.apps[app].spentTimeInHour *= scale;
            }

            if (this.stagedSession.switchActivities) {
                for (let i = 0; i < this.stagedSession.switchActivities.length; i += 1) {
                    this.stagedSession.stayTimeInSecond![i] *= scale;
                }
            }
        }

        this.calculateSessionEfficiency();
        this.monitor.stop();
    };

    private calculateSessionEfficiency() {
        if (this.stagedSession != null) {
            const boardDistractionList = this.props.timer.boardId
                ? this.props.kanban.boards[this.props.timer.boardId]?.distractionList || []
                : [];
            this.efficiencyAnalyser.update(
                this.props.timer.distractingList.concat(boardDistractionList)
            );
            this.stagedSession.efficiency = this.efficiencyAnalyser.analyse(this.stagedSession);
        }
    }

    private getElapsedTimeInSecond() {
        const now = new Date().getTime();
        // Remaining wall ms through the shared helper: while paused it reads
        // the frozen `leftTime`, not the stale `targetTime - now` -- the old
        // raw subtraction counted the paused wall time as elapsed, which let
        // a Finish after a long pause pass the minimum-time guard and write
        // the pause into a rotten record's `spentTimeInHour` (see
        // `sessionRemainingMs`).
        const timeSpan = sessionRemainingMs(this.props.timer, now);
        const duration = this.currentSessionDuration();
        // Nominal seconds elapsed: the raw span is wall time and has to be
        // scaled back before subtracting from the nominal duration (see
        // `elapsedSeconds`).
        return elapsedSeconds(timeSpan, timeScale(), duration);
    }

    /**
     * The card a confirmation without an explicit pick credits: the first card
     * of the focusing board's focused list. The ending mask preselects the
     * same one, so the tray, F5 and the mask's default all agree.
     */
    private defaultCardId(boardId?: string): string | undefined {
        const focusedListId =
            boardId === undefined ? undefined : this.props.kanban.boards[boardId]?.focusedList;
        if (focusedListId === undefined) {
            return undefined;
        }

        return (this.props.kanban.lists[focusedListId]?.cards ?? []).find(
            (cardId) => this.props.kanban.cards[cardId] !== undefined
        );
    }

    /**
     * `picked` comes from the ending mask, where `null` means the user chose
     * "No card" on purpose and `undefined` means no pick was offered (or the
     * caller has no UI, like the tray). Only the latter falls back to the
     * mask's own default.
     */
    private resolveCardId(picked: string | null | undefined, boardId?: string): string | undefined {
        if (picked === null) {
            return undefined;
        }

        // A DOM event reaches here when a caller forwards a button's `onClick`
        // unchanged (the mini strip's confirm buttons did): that is not a pick,
        // so fall back to the default instead of sending the event to the
        // main process, which rejects a non-string card id.
        const cardId = typeof picked === 'string' ? picked : undefined;
        return cardId ?? this.defaultCardId(boardId);
    }

    /**
     * `confirmedBoardId` and `confirmedCardId` are the focusing board and the
     * card snapshotted when the user clicked the ending mask (see
     * `onMaskClick`), not the live selection: what the record is credited to
     * must not change while this debounced handler runs.
     */
    private onSessionConfirmed = debounce(
        async (confirmedBoardId?: string, confirmedCardId?: string) => {
            if (this.monitor) {
                this.monitor.clear();
                this.monitor = undefined;
            }

            if (this.stagedSession === undefined) {
                // Resting session
                await this.props.timerFinished();
            } else {
                this.setState({ pomodoroNum: this.state.pomodoroNum + 1 });
                this.stagedSession.spentTimeInHour += this.extendedTimeInMinute / 60;
                this.extendedTimeInMinute = 0;
                // The recorder measures wall time; `spentTimeInHour` above is
                // the nominal length. Rescale the breakdown onto the final
                // total (extension included) so the treemap and the badge
                // cannot disagree — see `normalizeAppHours`.
                normalizeAppHours(this.stagedSession, this.stagedSession.spentTimeInHour);
                const boardId = confirmedBoardId;
                // `boardId` may point to a board that no longer exists (e.g.
                // deleted right after a session, or a corrupted value persisted
                // by older builds). Fall back to an unattributed session
                // instead of crashing on `kanban.boards[boardId]`.
                const focusedListId =
                    boardId === undefined
                        ? undefined
                        : this.props.kanban.boards[boardId]?.focusedList;
                if (boardId !== undefined && focusedListId !== undefined) {
                    this.stagedSession.boardId = boardId;
                    // One session belongs to at most one card: the mask's pick,
                    // or nothing when the user chose "No card".
                    await this.props.timerFinished(this.stagedSession, confirmedCardId);
                } else {
                    await this.props.timerFinished(this.stagedSession);
                }

                const finishedSessions = this.state.pomodorosToday.concat([this.stagedSession]);
                this.setState({
                    pomodorosToday: finishedSessions,
                    leftTime: '',
                });
                this.stagedSession = undefined;
            }

            const startNextSession = this.nextSessionStarter;
            this.nextSessionStarter = undefined;
            if (startNextSession !== undefined) {
                // A macrotask, not a timer: this rides on the tray's
                // start-after-confirm path, which must survive an occluded
                // window (see `nextMacroTask`).
                await nextMacroTask();
                startNextSession();
            } else {
                // Confirmed with no follow-up session: the tray was showing the
                // confirming disc -- put the idle app icon back. (A follow-up
                // start paints its own running icon via `updateLeftTime`.)
                this.resetStat();
            }
        },
        50
    );

    /**
     * `revealFromTray` carries the user's "open the window when a session
     * ends" setting. The main process refuses to pull a tray window forward
     * without it: its own `inTray` is the reliable copy.
     */
    private focusOnCurrentWindow(revealFromTray = false) {
        window.api.focusOnWindow(revealFromTray);
    }

    /**
     * Keeps the main process's quit guard in step with the ending mask.
     *
     * The masked session lives only in this component (`stagedSession`), so the
     * main process cannot derive it on its own; it refuses a quit while the
     * flag is set and asks for the mask to be brought forward. Cleared on
     * unmount as well: a boundary that replaced this page has nothing left to
     * confirm, and a crash page must still be able to quit.
     */
    private syncUnconfirmedSession = (has: boolean) => {
        window.api.setUnconfirmedSession(has);
    };

    /**
     * Quit was refused while a finished pomodoro is unconfirmed. The main
     * process restored and focused the window; this turns the mini strip or the
     * compact window into the layout the ending mask is designed for.
     */
    private onQuitBlocked = () => {
        if (this.props.timer.minimize) {
            this.props.setMinimize(false);
        }
        if (this.props.timer.compact) {
            this.props.setCompact(false);
        }
    };

    toggleMode = () => {
        // In compact mode the charts (800px wide) cannot fit the window, so
        // the button first expands back to the full size and then opens them.
        if (this.props.timer.compact) {
            this.props.setCompact(false);
        }
        this.setState((state) => {
            const more = !state.more;
            return { more };
        });
    };

    /**
     * Flip focus/rest and drop what the previous session held -- the timer, the
     * display stats, the monitor and the extension it was carrying. A mode
     * switch never carries a session over.
     *
     * `switchMode` guards this for the user's gestures (Shift+S, the two swap
     * buttons, the work/rest icon). The paths that start a *named* session call
     * it directly (`startNamedSession`, `startFocusing`), because there the
     * named session has to win over a paused one; see `startNamedSession`.
     */
    private performModeSwitch = () => {
        this.props.switchFocusRestMode();
        this.resetStat();
        // The extension only ever belonged to the session being dropped.
        this.extendedTimeInMinute = 0;
        if (this.monitor) {
            // Same as `onStop`: the session is thrown away whole, so its
            // screenshot files go with the record that referenced them.
            this.monitor.discard();
        }
    };

    switchMode = () => {
        if (this.props.timer.sessionEnding) {
            // Checked first: the ending mask owns this transition -- it confirms
            // the staged session and flips the mode itself -- and it keeps
            // `targetTime` until then, so the guard below would answer "a
            // session exists" and toast while the mask is already explaining
            // what is going on. Switching (or complaining) here would be noise.
            return;
        }

        // A session exists as soon as it started, not as soon as its first
        // ring step elapsed: `state.percent` stays 0 until the dial moves, so
        // the old `percent !== 0` guard let Tab (or the work/rest icon)
        // silently drop a session that had just been paused. Same predicate as
        // the buttons (see `sessionState.ts`), so the toast now matches what
        // the user sees.
        if (hasSession(this.props.timer)) {
            feedback.toast({
                kind: 'warning',
                content: FEEDBACK_MESSAGES.timer.cannotSwitchMode,
            });
            return;
        }

        this.performModeSwitch();
    };

    private onMaskClick = (pickedCardId?: string | null) => {
        this.props.setSessionEnding(false);
        // Snapshot the focusing board and the card: the session keeps both
        // for the confirmation, even if the selection changes right after.
        this.onSessionConfirmed(
            this.props.timer.boardId,
            this.resolveCardId(pickedCardId, this.props.timer.boardId)
        );
    };

    private onMaskButtonClick = async (pickedCardId?: string | null) => {
        this.props.setSessionEnding(false);
        // The mask button starts the session it names: the cycle's next one.
        this.nextSessionStarter = () => this.onStart();
        this.onSessionConfirmed(
            this.props.timer.boardId,
            this.resolveCardId(pickedCardId, this.props.timer.boardId)
        );
    };

    /**
     * While the ending mask is up, the tray items and F5 must not reuse the
     * mask button's auto-start: they name their own session (e.g. "Start
     * Focusing" skips the pending break). So first dismiss the mask — which
     * only confirms the staged session and flips the mode — and queue this
     * item's start for the moment the confirmation clears the expired timer.
     */
    private confirmMaskAndStart = (wantsFocusing: boolean) => {
        this.nextSessionStarter = () => this.startNamedSession(wantsFocusing);
        this.onMaskClick();
    };

    /**
     * Start (or resume) the session the caller names: the two tray items, and
     * the ending mask's own button once the confirmation is in.
     *
     * The decision itself lives in `namedSessionAction` (see `sessionState.ts`),
     * so the menu, the mask and the guard cannot drift apart again. What is left
     * here is the orchestration: a `start` for the other type has to switch
     * first, and that switch drops a paused session of that other type -- which
     * is why it cannot go through the guarded `switchMode` (that refusal used to
     * leave the paused session running, so "Start Focusing" resumed a break).
     *
     * After a mask confirmation the timer is already stopped and clean, so this
     * cannot resume the expired session (the ghost-session bug).
     */
    private startNamedSession = async (wantsFocusing: boolean) => {
        const action = namedSessionAction(this.props.timer, wantsFocusing);

        if (action === 'nothing') {
            return;
        }

        if (action === 'refuse') {
            // Safety net: the tray greys the Start entries out while a session
            // is live (see `trayMenuItems`), so this should not be reachable.
            feedback.toast({
                kind: 'warning',
                content: FEEDBACK_MESSAGES.timer.cannotSwitchMode,
            });
            return;
        }

        if (this.props.timer.isFocusing !== wantsFocusing) {
            this.performModeSwitch();
            try {
                // The switch dispatches asynchronously; wait for the flip to
                // become visible before reading the mode again, so a `start`
                // cannot pick up (or a `resume` cannot miss) the session the
                // switch just discarded.
                await waitUntil(() => this.props.timer.isFocusing === wantsFocusing);
            } catch (err) {
                console.error('[Timer] mode switch timed out; not starting', err);
                return;
            }
        }

        if (action === 'resume') {
            this.onResume();
        } else {
            this.onStart();
        }
    };

    private switchToKanban = () => {
        if (this.props.timer.boardId) {
            this.props.switchToKanban(this.props.timer.boardId);
        }
    };

    /**
     * Schedules one reminder chime. A session is announced twice -- now and
     * after a minute -- and both play the sound of the session that ended.
     *
     * Which sound that is comes from `reminderSound` and is taken here, once:
     * a minute later `isFocusing` / `iBreak` describe the next session.
     */
    private remindUserTimeout = (timeout = 0) => {
        const reminder = reminderSound(this.props.timer, LONG_BREAK_INTERVAL);
        if (reminder === undefined) {
            return;
        }

        setTimeout(() => {
            if (this.props.timer.sessionEnding) {
                this.focusOnCurrentWindow();
                playSound(reminder.path, reminder.volume).catch(() => {
                    this.reportSoundFailure(reminder.path, reminder.volume);
                });
            }
        }, timeout);
    };

    /**
     * A chosen file can be moved or deleted behind the app's back, and Chromium
     * cannot decode every format the picker offers. Fall back to the bundled
     * chime, and say so once per run rather than silently playing something
     * the user did not choose.
     */
    private reportSoundFailure(path?: string, volume = 0.5) {
        if (path !== undefined) {
            playSound(undefined, volume).catch((error) => console.error(error));
        }

        if (path === undefined || this.soundFailureShown) {
            return;
        }

        this.soundFailureShown = true;
        feedback.toast({
            kind: 'warning',
            content: t('settings.notification.soundFailed', soundName(path)),
        });
    }

    private extendCurrentSession = (minutes: number) => {
        if (this.monitor) {
            this.monitor.resume();
        } else if (__DEV__) {
            throw new Error();
        } else {
            this.monitor = new Monitor(() => {}, 1000, this.props.timer.screenShotInterval);
            this.monitor.start();
        }

        // The extension stays NOMINAL (+5 means five minutes of focused time
        // in the statistics and for the Finish guard); only the clock's
        // target is compressed by the dev time scale, in the reducer (see
        // `extendCurrentSession` in `action.ts`).
        this.extendedTimeInMinute += minutes;
        this.props.extendCurrentSession(minutes * 60);
        this.props.setSessionEnding(false);
        // The countdown tick repaints the running icon (the post-extend
        // remainder differs from the confirming reset's default, so its
        // minute-slice check passes); this frame just gets there first.
        requestAnimationFrame(this.updateLeftTime);
    };

    private onFinishButtonClick = async () => {
        const { isFocusing, minFinishDuration } = this.props.timer;
        if (!isFocusing) {
            return this.onDone(false);
        }

        // The minimum is a setting (settings page -> Timer section), not a
        // constant: a session that is still below it cannot be finished. The
        // effective value is the one the settings page shows as well -- a
        // stored minimum longer than the focus session could never be reached
        // (the session ends by itself), so the focus duration caps it. `0`
        // disables the guard, and then this branch is unreachable.
        //
        // The extension minutes of the ending mask's +5/+10 buttons count as
        // focused time (`focusedSeconds` undoes the rewind of
        // `getElapsedTimeInSecond` and matches what `onSessionConfirmed` later
        // writes into `spentTimeInHour`), so extending can never make Finish
        // unavailable again.
        const minFinish = effectiveMinFinishDuration(
            minFinishDuration,
            this.currentSessionDuration()
        );
        const eTime = focusedSeconds(this.getElapsedTimeInSecond(), this.extendedTimeInMinute);
        if (isFinishTooEarly(eTime, minFinish)) {
            feedback.toast({
                kind: 'warning',
                content: FEEDBACK_MESSAGES.timer.finishTooEarly(Math.ceil(minFinish / 60)),
            });
            return;
        }

        await this.onDone(false, true);
    };

    switchSider = () => {
        this.setState((state) => ({ showSider: !state.showSider }));
    };

    onKeyDown = (keyName: string) => {
        switch (keyName) {
            case 'f5':
                // While the ending mask is up, F5 follows the mask button: it
                // confirms the staged session and starts the next session of
                // the cycle (the one the button names). The start is deferred
                // until the confirmation has flipped the mode; starting
                // earlier would resume the expired timer (ghost session,
                // duplicate prompts).
                if (this.props.timer.sessionEnding) {
                    this.onMaskButtonClick();
                    return;
                }

                if (this.props.timer.targetTime == null) {
                    return this.onStart();
                }

                this.onResume();
                break;

            case 'f6':
                this.onPause();
                break;

            case 'shift+s':
                // Shift+S switches focus/rest. Tab stays with the browser: it
                // walks focus through the page, and the old bare-Tab binding
                // (plus its preventDefault) left keyboard users no way to
                // reach the controls at all.
                //
                // A modal dialog (card/board editor, feedback confirms)
                // outranks the mode switch: the binding is document-level (the
                // Timer page stays mounted on every tab), so without this gate
                // a Shift+S aimed at the editor would also switch the page
                // behind it. The check is VISIBILITY-based (see `isModalOpen`)
                // and does not look at the event target, because focus inside
                // an editor often sits outside any field: on the wrap div
                // (tabIndex=-1, so clicking a blank spot focuses it) or even
                // on <body> after the label editor's Add button drops focus.
                // An existence check would not do: antd 3 leaves a closed
                // dialog's root in the DOM.
                //
                // Typing needs no gate (an editable target never reaches this
                // callback), and the ending mask is a plain div, not an antd
                // modal, so its F5 handling is unaffected here (switchMode
                // keeps refusing while it is up, see TimerState.sessionEnding).
                if (isModalOpen()) {
                    return;
                }

                this.switchMode();
                break;
        }

        return;
    };

    /**
     * Turns a child's render failure into the fallback below.
     *
     * Without this hook React re-renders this boundary with unchanged state
     * after `componentDidCatch`, which recreates the failing child and throws
     * again -- the error then escapes to `AppErrorBoundary`, the whole window
     * becomes the error page, and unmounting `Timer` discards the running
     * session. Rendering the fallback instead makes the recovery render safe.
     */
    static getDerivedStateFromError(): Partial<State> {
        return { hasError: true };
    }

    retry = () => {
        this.setState({ hasError: false });
    };

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
        // A failure inside the timer page is contained here (the rest of the
        // app keeps working), but it still has to reach crash.log -- otherwise
        // the most frequent crash would be the one nobody can see. The notice
        // carries the copy and the "Open Log Folder" button the old toast had
        // no room for; it is raised once per fingerprint, not once per render.
        reportRendererError('component', error, {
            scope: 'timer',
            componentStack: errorInfo.componentStack,
            notify: true,
        });
    }

    minimize = () => {
        this.props.setMinimize(!this.props.timer.minimize);
    };

    toggleTheme = () => {
        const { themeId, lightThemeId, darkThemeId, followSystemTheme } = this.props.timer;
        // While following the OS, the displayed palette is whichever saved
        // preference matches the system, not the stored `themeId`; toggling
        // must switch away from what the user actually sees.
        const currentBase = followSystemTheme
            ? systemPrefersDark()
                ? 'dark'
                : 'light'
            : themeBaseOf(themeId);
        const nextThemeId =
            currentBase === 'dark' ? lightThemeId || LIGHT_THEME_ID : darkThemeId || DARK_THEME_ID;
        this.props.setThemeId(nextThemeId);
        // Picking a theme explicitly takes over from the OS preference.
        if (followSystemTheme) {
            this.props.setFollowSystemTheme(false);
        }
    };

    /**
     * Replaces the page after a child failed to render, without unmounting
     * `Timer` itself.
     *
     * The instance has to survive: `componentWillUnmount` calls
     * `monitor.discard()`, which drops the running session and deletes its
     * screenshots. A boundary *around* this component would therefore lose the
     * pomodoro it is meant to protect. Rendering from here keeps the monitor,
     * the countdown interval and the tray entries alive; only the failed
     * subtree is gone, and Retry rebuilds it.
     *
     * The ending mask lives in that subtree, so a session that finishes while
     * the fallback is up can still be confirmed from the tray menu (its
     * "Start Focusing" / "Start Break" entries confirm the staged session
     * first, see `onTrayAction`).
     */
    private renderFallback() {
        const { leftTime } = this.state;
        return (
            <Layout style={{ backgroundColor: 'transparent' }} ref={this.selfRef}>
                <ErrorFallback>
                    <ErrorFallbackTitle>{t('timer.error.title')}</ErrorFallbackTitle>
                    <ErrorFallbackBody>{t('timer.error.body')}</ErrorFallbackBody>
                    {leftTime ? (
                        <ErrorFallbackTime>
                            {t('timer.error.remaining')} {leftTime}
                        </ErrorFallbackTime>
                    ) : undefined}
                    <ErrorFallbackActions>
                        <Button type="primary" onClick={this.retry}>
                            {t('timer.error.retry')}
                        </Button>
                        <Button onClick={() => window.api?.openLogDir?.()}>
                            {t('crash.logFolder')}
                        </Button>
                    </ErrorFallbackActions>
                </ErrorFallback>
            </Layout>
        );
    }

    render() {
        if (this.state.hasError) {
            return this.renderFallback();
        }

        const { leftTime, percent, secondsLeft, more, pomodorosToday } = this.state;
        const { isRunning, minimize, compact, isFocusing, sessionEnding } = this.props.timer;
        // One predicate for "a session exists" (running, or paused with time
        // left), shared with `switchMode` and the mini layout so the three
        // views can never disagree; see `sessionState.ts`.
        const hasActiveSession = hasSession(this.props.timer);
        const shownLeftTime =
            hasActiveSession && leftTime.length ? leftTime : this.defaultLeftTime();
        const modeLabel = isFocusing
            ? t('timer.stats.focusing')
            : this.props.timer.iBreak % LONG_BREAK_INTERVAL === 0
              ? t('timer.session.longBreak')
              : t('timer.session.shortBreak');
        const boardId = this.props.timer.boardId;

        if (minimize) {
            const name = boardId && this.props.kanban.boards[boardId]?.name;
            return (
                <Layout style={{ backgroundColor: 'transparent' }} ref={this.selfRef}>
                    <Hotkeys keyName={'f5,f6,shift+s'} onKeyDown={this.onKeyDown} />
                    <MiniLogger
                        stop={this.requestStop}
                        finish={this.onFinishButtonClick}
                        expand={this.minimize}
                        /* One predicate for "a session exists", shared with the
                           normal/compact pages and `switchMode`; see
                           `sessionState.ts`. */
                        hasSession={hasActiveSession}
                        isFocusing={isFocusing}
                        isRunning={isRunning}
                        /* One handler for both states, exactly like the
                           normal/compact page's play button: pauses while the
                           session runs, resumes it while it is paused. */
                        pause={this.onPauseResumeOrStart}
                        percentage={percent}
                        play={this.onPauseResumeOrStart}
                        /* Whole remaining seconds: the mini second hand is
                           anchored to it (cumulative clockwise angle, see
                           `secondHand.ts`), so it stays true to wall time
                           instead of free-running. `undefined` while idle
                           hides the hand, exactly like the dial it belongs
                           to. */
                        secondsLeft={secondsLeft}
                        pomodorosToday={pomodorosToday.length}
                        switch={this.switchMode}
                        task={name || ''}
                        time={shownLeftTime.slice(0, 2)}
                        style={{ zIndex: 999, overflow: 'hidden' }}
                        isConfirming={sessionEnding}
                        extendCurrentSession={this.extendCurrentSession}
                        stagedPomodoro={this.stagedSession}
                        /* Wrapped, not passed straight through: these are
                           `onClick` handlers, and React would hand the click
                           event to `onMaskClick` as the picked card id. */
                        confirm={() => this.onMaskClick()}
                        confirmAndStartNextSession={() => this.onMaskButtonClick()}
                    />
                </Layout>
            );
        }

        const listId =
            boardId !== undefined ? this.props.kanban.boards[boardId]?.focusedList : undefined;

        return (
            <Layout style={{ backgroundColor: 'transparent' }} ref={this.selfRef}>
                <Hotkeys keyName={'f5,f6,shift+s'} onKeyDown={this.onKeyDown} />
                <TimerMask
                    extendCurrentSession={this.extendCurrentSession}
                    newPomodoro={this.stagedSession}
                    showMask={sessionEnding}
                    onCancel={this.onMaskClick}
                    onStart={this.onMaskButtonClick}
                    pomodoros={pomodorosToday}
                />
                {!compact && listId !== undefined && boardId !== undefined ? (
                    <TimerSider
                        boardId={boardId}
                        boardName={this.props.kanban.boards[boardId]?.name}
                        board={this.props.kanban.boards[boardId]}
                        boards={this.props.kanban.boards}
                        showSider={this.state.showSider}
                        openBoard={this.switchToKanban}
                        toggleSider={this.switchSider}
                    />
                ) : undefined}
                <TimerLayout $compact={compact} ref={this.mainDiv}>
                    <Hint
                        label={compact ? t('timer.controls.normal') : t('timer.controls.compact')}
                        placement="bottom"
                    >
                        <Button
                            onClick={() => this.props.setCompact(!compact)}
                            shape={'circle'}
                            aria-label={
                                compact ? t('timer.controls.normal') : t('timer.controls.compact')
                            }
                            style={{
                                position: 'absolute',
                                zIndex: 50,
                                top: 14,
                                right: 52,
                            }}
                        >
                            <CompactModeIcon $compact={compact} />
                        </Button>
                    </Hint>
                    <Hint label={t('timer.controls.minimize')} placement="bottom">
                        <Button
                            icon={<Icon type={'fullscreen-exit'} />}
                            onClick={this.minimize}
                            shape={'circle'}
                            aria-label={t('timer.controls.minimize')}
                            style={{
                                position: 'absolute',
                                zIndex: 50,
                                top: 14,
                                right: 14,
                            }}
                        />
                    </Hint>
                    {!compact && (
                        <HelpIcon storyName={'allStories'} resume={true} style={HELP_ICON_STYLE} />
                    )}
                    <TimerInnerLayout $compact={compact}>
                        <ProgressContainer>
                            <Progress
                                type="circle"
                                strokeColor="#e84545"
                                strokeLinecap="round"
                                percent={percent}
                                width={compact ? 240 : 300}
                                style={{
                                    margin: '0 auto',
                                }}
                            >
                                <ProgressTextContainer>
                                    <div
                                        style={{ marginBottom: 12 }}
                                        key="leftTime"
                                        id="left-time-text"
                                    >
                                        {shownLeftTime}
                                    </div>
                                    <ModeSummary>
                                        {modeLabel}
                                        {' · '}
                                        <TomatoIcon
                                            role="img"
                                            aria-label={t('timer.stats.pomodorosToday')}
                                        />
                                        {pomodorosToday.length}
                                    </ModeSummary>
                                </ProgressTextContainer>
                            </Progress>
                        </ProgressContainer>

                        <ThemeToggleRow $compact={compact}>
                            <Hint label={t('timer.controls.switchTheme')}>
                                <ThemeToggle
                                    type="bulb"
                                    onClick={this.toggleTheme}
                                    aria-label={t('timer.controls.switchTheme')}
                                    {...pressable()}
                                />
                            </Hint>
                        </ThemeToggleRow>

                        <div
                            style={{
                                margin: compact ? '0 auto 0.6em auto' : '0 auto 2em auto',
                                textAlign: 'center',
                            }}
                        >
                            <FocusSelector width={compact ? 200 : 240} />
                        </div>
                        <ButtonRow>
                            <div id="start-timer-button" style={{ lineHeight: 0 }}>
                                {isRunning ? (
                                    <Hint label={t('timer.controls.pause')}>
                                        <Button
                                            icon={<Icon type="pause" />}
                                            shape={'circle'}
                                            aria-label={t('timer.controls.pause')}
                                            onClick={this.onPauseResumeOrStart}
                                        />
                                    </Hint>
                                ) : (
                                    <Hint label={t('timer.controls.start')}>
                                        <Button
                                            icon={<Icon type="caret-right" />}
                                            shape={'circle'}
                                            aria-label={t('timer.controls.start')}
                                            onClick={this.onPauseResumeOrStart}
                                        />
                                    </Hint>
                                )}
                            </div>
                            {hasActiveSession ? (
                                <Hint label={t('timer.controls.finish')}>
                                    <Button
                                        icon={<Icon type="check" />}
                                        shape={'circle'}
                                        aria-label={t('timer.controls.finish')}
                                        onClick={this.onFinishButtonClick}
                                    />
                                </Hint>
                            ) : (
                                <Hint label={t('timer.controls.switchMode')}>
                                    <Button
                                        id="mode-switching-button"
                                        icon={<Icon type="swap" />}
                                        shape="circle"
                                        aria-label={t('timer.controls.switchMode')}
                                        onClick={this.switchMode}
                                    />
                                </Hint>
                            )}
                            <div id="stop-timer-button" style={{ lineHeight: 0 }}>
                                <Hint label={t('timer.controls.stop')}>
                                    <Button
                                        shape="circle"
                                        icon={<Icon type="close" />}
                                        aria-label={t('timer.controls.stop')}
                                        onClick={this.requestStop}
                                    />
                                </Hint>
                            </div>
                            {this.state.pomodorosToday.length ? (
                                <Hint label={t('timer.controls.todayStats')}>
                                    <Button
                                        id="more-timer-button"
                                        icon={<Icon type="bar-chart" />}
                                        shape="circle"
                                        aria-label={t('timer.controls.todayStats')}
                                        onClick={this.toggleMode}
                                    />
                                </Hint>
                            ) : undefined}
                        </ButtonRow>

                        <MoreInfo>
                            <Hint label={t('timer.stats.pomodorosToday')}>
                                <PomodoroNumView
                                    pomodoros={this.state.pomodorosToday}
                                    showNum={false}
                                    animation={isRunning}
                                    tick={secondsLeft}
                                    compact={compact}
                                    chooseRecord={this.props.setChosenRecord}
                                />
                            </Hint>
                        </MoreInfo>

                        {more ? (
                            <MoreInfo>
                                <h2>{t('timer.stats.timeSpent')}</h2>
                                <BoardTimeline
                                    records={this.state.pomodorosToday}
                                    boards={this.props.kanban.boards}
                                    useManualBoardColors={this.props.timer.chartUsesBoardColors}
                                    onChooseRecord={this.props.setChosenRecord}
                                />
                                <PomodoroTimeTreemap
                                    pomodoros={this.state.pomodorosToday}
                                    boards={this.props.kanban.boards}
                                    useManualBoardColors={this.props.timer.chartUsesBoardColors}
                                    width={800}
                                />
                                <Divider />

                                <h2>{t('timer.stats.wordCloud')}</h2>
                                <AsyncWordCloud
                                    records={this.state.pomodorosToday}
                                    width={800}
                                    height={400}
                                    style={WORD_CLOUD_STYLE}
                                />
                            </MoreInfo>
                        ) : undefined}
                    </TimerInnerLayout>
                </TimerLayout>
            </Layout>
        );
    }
}

export default Timer;
