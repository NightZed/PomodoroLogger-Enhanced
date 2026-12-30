import React, { FunctionComponent, useCallback, useEffect, useState } from 'react';
import { KanbanActionTypes } from './action';
import { KanbanState, uiStateNames } from './reducer';
import { BoardActionTypes, getCardView } from './Board/action';
import { Button, Form, Layout, Segmented, Select } from 'antd';
import { Hint } from '../../../components/common/Hint/Hint';
import { AntdIcon as Icon, IconComponent } from '../antdIcon';
import { feedback, FEEDBACK_MESSAGES } from '../feedback';
import Board from './Board';
import styled from 'styled-components';
import { Overview } from './Board/Overview';
import { formatTimeYmdHm } from '../Visualization/Timeline';
import { CreatedTime } from './style/CreatedTime';
import { LabelButton } from '../../style/form';
import backIcon from '../../../res/back.svg';
import { TITLE_BAR_HEIGHT } from '../AppTitleBar/tokens';
import { Label } from './style/Form';
import Hotkeys from '../Hotkeys';
import { uid } from '../../../utils/uid';
import { TimerActionTypes, TimerManager, tabType } from '../Timer/action';
import { isShallowEqualByKeys } from '../../utils';
import { thinScrollBar } from '../../style/scrollbar';
import { EditKanbanForm } from './BoardEditor';
import { PlayPauseButton } from './Board/PlayPauseButton';
import { UnassignedPanel } from './Board/UnassignedPanel';
import { useUnassignedSessions } from './Board/useUnassignedSessions';
import { BoardlessSessionsPanel } from './Board/BoardlessSessionsPanel';
import { useBoardlessSessions } from './Board/useBoardlessSessions';
import { Search } from '../../../components/common/Search/Search';
import { getBoardSearchTags } from './boardTags';
import { compileCardSearch } from './search';
import { PomodoroRecord } from '../../monitor/type';
import { BoardColorStyle, CardView } from './type';
import { debounce } from 'lodash';
import { dragActivity } from './dragActivity';
import { useI18n } from '../../i18n';
import { useThemeTokens } from '../../theme/useThemeTokens';
import { createBoardColorOf } from '../../../components/Visualization/boardColors';
import { BoardMarkIcon, resolveBoardMark } from './boardMarks';
import type { PlainMessageKey } from '../../../shared/i18n';
import type { SessionEditsResult } from '../../../shared/sessionEdits';

const { Option } = Select;

/**
 * The board's card display modes. Icons keep the header compact; the per-option
 * `tooltipKey` names each mode, so the header does not need a "Card view" label.
 */
const CARD_VIEW_OPTIONS: { value: CardView; icon: React.ReactNode; tooltipKey: PlainMessageKey }[] =
    [
        {
            value: 'title',
            icon: <Icon type="align-left" />,
            tooltipKey: 'kanban.page.cardTitleOnly',
        },
        {
            value: 'preview',
            icon: <Icon type="file-text" />,
            tooltipKey: 'kanban.page.cardPreview',
        },
        { value: 'full', icon: <Icon type="expand" />, tooltipKey: 'kanban.page.cardFull' },
    ];

/**
 * antd's Segmented track uses `colorBgLayout`, which this app maps to the page
 * background, so the track disappeared into the board header. Style it as a
 * 32px bordered pill that matches the search bar and the circular icon buttons;
 * the selected segment uses the same elevated surface as those buttons.
 *
 * Shared by every header segmented: the card view of a board and both the
 * visibility and view-mode switches of the overview.
 */
const HeaderSegmented = styled.div`
    display: inline-flex;
    flex: none;
    align-items: center;
    height: 32px;
    margin: 0 4px;

    /* Double the wrapper class so the rules beat antd's cssinjs output
       regardless of injection order (see the GlobalStyle specificity notes). */
    && .ant-segmented {
        height: 32px;
        padding: 2px;
        box-sizing: border-box;
        background: var(--pl-bg-sunken);
        border: 1px solid var(--pl-border);
        border-radius: 9999px;
        color: var(--pl-text-secondary);

        .ant-segmented-item {
            border-radius: 9999px;
        }

        .ant-segmented-item-label {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 26px;
            line-height: 26px;
            padding: 0 8px;
        }

        .ant-segmented-item:not(.ant-segmented-item-selected):hover {
            color: var(--pl-text);
        }

        .ant-segmented-item-selected,
        .ant-segmented-thumb {
            background: var(--pl-bg-elevated);
            color: var(--pl-text);
            box-shadow: 0 0 0 1px var(--pl-border);
        }
    }
`;

/**
 * Icon-only segments need an accessible name of their own: the icon inside a
 * `label` is all a screen reader would otherwise read ("eye", "appstore").
 */
const SegmentLabel = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 4px;
`;

const SegmentCount = styled.span`
    font-size: 12px;
    line-height: 1;
    opacity: 0.75;
`;

const Content = styled.main`
    margin: 0;
    overflow: auto;
    /* The board view never scrolls this surface (Board is height: 100% and
       scrolls its own columns), so a reserved gutter/border would only shift
       the columns right for a scrollbar that is not going to appear. The
       overview scrolls here, but it is a left-aligned fluid grid with no
       centred column to protect, so it takes the same 4px bar only when it
       actually scrolls. */
    ${thinScrollBar}
`;

export const TextAreaContainer = styled.div`
    textarea {
        ${thinScrollBar}
    }
`;

const Title = styled.h1`
    user-select: none;
    color: var(--pl-text);
    max-width: calc(100vw - 380px);
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 22px;
    vertical-align: bottom;
`;

const TitleText = styled.span`
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const Header = styled.div`
    margin: 0 16px;
    position: relative;

    .header-right {
        position: absolute;
        top: 0;
        right: 0;
    }
`;

interface FormValue {
    name: string;
    description: string;
    hidden?: boolean;
    icon?: string;
    color?: string;
    colorStyle?: BoardColorStyle;
}

interface Props extends KanbanState, KanbanActionTypes, BoardActionTypes, TimerActionTypes {
    timerManager?: TimerManager;
    isFocusingOnChosenBoard: boolean;
    isTimerRunning: boolean;
    /**
     * The record shown in the fullscreen Sankey overlay, if any. The overlay
     * is app-level (it stays up across tabs) and owns its own Esc, so this
     * page's Esc handler stands down while it is open -- see `onKeyDown`.
     */
    chosenRecord?: PomodoroRecord;
    /**
     * The active page. This component outlives its page (the 10-minute grace
     * of `DestroyOnTimeoutWrapper`) while its pane is only hidden -- and
     * hidden DOM does not stop document-level hotkeys -- so its bindings and
     * the search bar register/unregister with the tab instead of living as
     * long as the component.
     */
    currentTab: tabType;
    /** Writes a session-edit transaction's card state back into the store. */
    applyEdits: (result: SessionEditsResult) => void;
}

export const Kanban: FunctionComponent<Props> = React.memo(
    (props: Props) => {
        const {
            changeAppTab,
            chosenRecord,
            currentTab,
            fetchBoards,
            focusOn,
            isFocusingOnChosenBoard,
            isTimerRunning,
            setChosenBoardId,
            setCardView,
            setSearchReg,
            setSearchRegex,
            setSortDirection,
            timerManager,
        } = props;
        // Read through a hook, not through props: the `React.memo` comparator
        // below does not compare the language.
        const { t } = useI18n();
        const { tokens } = useThemeTokens();
        const { chosenBoardId, sortDirection } = props.kanban;
        const chosenBoard = chosenBoardId === undefined ? undefined : props.boards[chosenBoardId];
        const chosenMark =
            chosenBoard === undefined
                ? undefined
                : resolveBoardMark(
                      chosenBoard,
                      createBoardColorOf(props.boards, tokens),
                      tokens.bg
                  );
        const headerMarkStyle = chosenMark
            ? {
                  ...chosenMark.surfaceStyle,
                  ...(chosenMark.style
                      ? { padding: '6px 10px', borderRadius: 8, marginBottom: 6 }
                      : {}),
              }
            : undefined;
        const searchRegex = !!props.kanban.searchRegex;
        const searchInvalid = React.useMemo(
            () => compileCardSearch(props.kanban.searchReg, searchRegex).invalid,
            [props.kanban.searchReg, searchRegex]
        );
        const [boardForm] = Form.useForm();
        const [visible, setVisible] = useState(false);
        const [showTable, setShowTable] = useState(false);
        // Local to the page on purpose: which board scope the overview shows is
        // a transient view choice, not a setting worth persisting.
        const [showHidden, setShowHidden] = useState(false);
        // Board-name filter of the overview. Kept out of the store: `searchReg`
        // means "filter the cards of the open board" and is read by `List` and
        // `Card`; the overview filters board names before any board is open.
        const [overviewKeyword, setOverviewKeyword] = useState('');
        const [editingBoardId, setEditingBoardId] = useState<string | undefined>('');
        const [unassignedOpen, setUnassignedOpen] = useState(false);
        const [boardlessOpen, setBoardlessOpen] = useState(false);
        /**
         * Bumped when the page is left during a drag, so the board below is
         * remounted and dnd starts over with a clean context. See the effect.
         */
        const [dragEpoch, setDragEpoch] = useState(0);
        // Sessions of the chosen board that no card counts. Read here so the
        // header button and the panel share one query.
        const {
            rows: unassignedRows,
            total: unassignedTotal,
            reload: reloadUnassigned,
            loadMore: loadMoreUnassigned,
            loading: unassignedLoading,
            failed: unassignedFailed,
            loadingMore: unassignedLoadingMore,
            hasMore: unassignedHasMore,
            loadRecord: loadUnassignedRecord,
        } = useUnassignedSessions(props.kanban.chosenBoardId, props.kanban.unassignedRevision);
        // Sessions no board can show. Queried only on the overview: an open
        // board has its own unassigned list.
        const {
            rows: boardlessRows,
            total: boardlessTotal,
            reload: reloadBoardless,
            loadMore: loadMoreBoardless,
            loading: boardlessLoading,
            failed: boardlessFailed,
            loadingMore: boardlessLoadingMore,
            hasMore: boardlessHasMore,
            loadRecord: loadBoardlessRecord,
        } = useBoardlessSessions(
            props.kanban.unassignedRevision,
            props.kanban.chosenBoardId === undefined
        );
        React.useEffect(() => {
            if (unassignedOpen) {
                void reloadUnassigned();
            }
        }, [unassignedOpen, reloadUnassigned]);
        React.useEffect(() => {
            if (boardlessOpen) {
                void reloadBoardless();
            }
        }, [boardlessOpen, reloadBoardless]);
        const hiddenBoardCount = React.useMemo(
            () => Object.values(props.boards).filter((board) => board.hidden).length,
            [props.boards]
        );
        /** One string for the segment's tooltip and its accessible name. */
        const hiddenBoardsLabel = t('kanban.page.hiddenBoards', hiddenBoardCount);
        const getSuggestions = React.useCallback(() => {
            const board = props.kanban.chosenBoardId
                ? props.boards[props.kanban.chosenBoardId]
                : undefined;
            if (!board) {
                return [];
            }

            // One pool of content #tags and card labels, ordered by unified
            // card count with alphabetical ties -- see getBoardSearchTags.
            // Content tags are extracted from the cards' current markdown, so
            // the panel always matches the store: deleting the `#` of a tag
            // or removing a card drops its suggestion immediately. (The old
            // render-time TagManager registry only ever accumulated, so a
            // deleted tag stayed suggested until an app restart.)
            return getBoardSearchTags(board, props.lists, props.cards);
            // Only the chosen id matters here, not every unrelated kanban
            // update; including the whole slice re-created the callback (and
            // the Search bar's tag list) on each tick.
        }, [props.cards, props.lists, props.boards, props.kanban.chosenBoardId]);
        const onShowTableChange = (value: boolean) => {
            setShowTable(value);
        };
        // Recreating the debounced function on every render leaves a pending
        // timer behind each time and never cancels the previous one; keep a
        // single instance and cancel it on unmount instead.
        const search = React.useMemo(() => debounce(setSearchReg, 200), [setSearchReg]);
        useEffect(() => () => search.cancel(), [search]);
        // The search is a transient filter of this page. Leaving it must not
        // keep the board (or the Timer sider's focused-list preview) filtered
        // with no search box in sight. Cancel the pending debounce first: a
        // keystroke from the last 200ms would otherwise write the old query
        // back after the clear. `currentTab` is used instead of `enabled` on
        // the Search bar because this component outlives its page (the
        // DestroyOnTimeoutWrapper grace) and the store must be clean even
        // while it is only hidden.
        useEffect(() => {
            if (currentTab === 'kanban') {
                return;
            }
            search.cancel();
            setSearchReg(undefined);
            // Regex mode is a search-session choice; leaving the page drops it
            // so the next visit starts with the literal default.
            setSearchRegex(false);
            // The overview's name filter is page-local, so nothing else clears
            // it; leaving with it set would show a filtered grid (and an empty
            // search box) on return.
            setOverviewKeyword('');
        }, [currentTab, setSearchReg, setSearchRegex, search]);
        React.useEffect(() => {
            if (currentTab === 'kanban' || !dragActivity.dragging) {
                return;
            }

            // Leaving the page hides this pane, which takes the drop target
            // away from dnd: `onDragEnd` never runs, so the `pointer-events:
            // none` styles it injects for the drag stay on every card and the
            // board is inert when the page comes back. Remounting the board
            // (its key below) throws that half-finished session away.
            dragActivity.reset();
            setDragEpoch((epoch) => epoch + 1);
        }, [currentTab]);
        const valueHandler: (values: FormValue) => void = ({
            name,
            description,
            hidden,
            icon,
            color,
            colorStyle,
        }) => {
            const marks = { icon, color, colorStyle };
            if (editingBoardId === undefined) {
                if (icon || color || colorStyle) {
                    props.addBoard(uid(), name, description, marks);
                } else {
                    props.addBoard(uid(), name, description);
                }
            } else {
                const current = props.boards[editingBoardId];
                const marksChanged =
                    current === undefined ||
                    current.icon !== icon ||
                    current.color !== color ||
                    current.colorStyle !== colorStyle;
                if (marksChanged) {
                    props.editBoard(editingBoardId, name, description, !!hidden, marks);
                } else {
                    // Edit board
                    props.editBoard(editingBoardId, name, description, !!hidden);
                }
            }
        };
        const handleSave = (values: FormValue) => {
            valueHandler(values);
            setTimeout(() => boardForm.resetFields(), 200);
            setVisible(false);
        };
        const handleCancel = () => {
            setVisible(false);
        };
        useEffect(() => {
            fetchBoards();
        }, [fetchBoards]);

        // Read the boards through a ref so this callback stays stable: it is
        // passed down to the memoized overview, and a new identity used to
        // re-render every board brief whenever the page rendered.
        const boardsRef = React.useRef(props.boards);
        boardsRef.current = props.boards;
        const showConfigById = useCallback(
            (id?: string) => {
                setEditingBoardId(id);
                setVisible(true);
                // Each open is a fresh editing session. `setFieldsValue` only
                // writes values -- antd keeps validation errors separately --
                // so without this the previous visit's "name required" error
                // would still be shown over the next board's (valid) name.
                boardForm.resetFields();
                if (id === undefined) {
                    boardForm.setFieldsValue({ name: '', description: '' });
                } else {
                    const board = boardsRef.current[id];
                    if (board !== undefined) {
                        boardForm.setFieldsValue({
                            name: board.name,
                            description: board.description,
                        });
                    }
                }
            },
            [boardForm]
        );

        const addBoard = useCallback(() => {
            showConfigById();
        }, [showConfigById]);

        const showBoardSettingMenu = () => {
            showConfigById(props.kanban.chosenBoardId);
        };

        const onDelete = () => {
            if (props.kanban.chosenBoardId) {
                props.deleteBoard(props.kanban.chosenBoardId);
            } else if (props.kanban.configuringBoardId) {
                props.deleteBoard(props.kanban.configuringBoardId);
            }

            setVisible(false);
        };

        const boardNameValidator = (name: string) => {
            return -1 === Object.values(props.boards).findIndex((v) => v.name === name);
        };

        const goBack = React.useCallback(() => {
            setChosenBoardId(undefined);
        }, [setChosenBoardId]);

        const choose = React.useCallback(() => {
            if (!chosenBoardId) {
                return;
            }

            focusOn(chosenBoardId);
            if (!timerManager) {
                return;
            }

            if (isFocusingOnChosenBoard && isTimerRunning) {
                feedback.toast({ kind: 'info', content: FEEDBACK_MESSAGES.kanban.paused });
                timerManager.pause();
            } else {
                feedback.toast({
                    kind: 'success',
                    content: FEEDBACK_MESSAGES.kanban.startFocusing,
                });
                timerManager.start(chosenBoardId);
            }
        }, [chosenBoardId, focusOn, isFocusingOnChosenBoard, isTimerRunning, timerManager]);

        const onKeyDown = React.useCallback(
            (name: string) => {
                switch (name) {
                    case 'esc':
                        // The fullscreen Sankey overlay (opened from the Timer
                        // or History page) stays up across tabs and owns its
                        // own Esc -- handling it here too would close the
                        // overlay AND navigate on one press. While a dialog is
                        // open the shared wrapper blocks this binding, and
                        // while typing the target filter blocks it.
                        if (chosenRecord) {
                            break;
                        }

                        if (chosenBoardId) {
                            goBack();
                        } else {
                            changeAppTab('timer');
                        }
                        break;
                    case 'ctrl+n':
                        if (!chosenBoardId) {
                            addBoard();
                        }
                        break;
                }
            },
            [addBoard, changeAppTab, chosenBoardId, chosenRecord, goBack]
        );

        const onCardViewChange = React.useCallback(
            (v: CardView) => {
                if (chosenBoardId) {
                    setCardView(chosenBoardId, v);
                }
            },
            [chosenBoardId, setCardView]
        );
        const toggleSortDirection = React.useCallback(() => {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        }, [setSortDirection, sortDirection]);

        return (
            <Layout
                style={{
                    padding: 4,
                    height: `calc(100vh - ${TITLE_BAR_HEIGHT}px)`,
                    backgroundColor: 'transparent',
                }}
            >
                <Header style={headerMarkStyle}>
                    {/* Bound only while this pane is the active page; see
                        `Props.currentTab`. The 10-minute grace keeps this
                        component mounted after a tab switch, and bindings
                        firing over another page would be both surprising and
                        a focus trap. Esc is the documented "go back" shortcut;
                        it stands down while the fullscreen Sankey overlay is
                        open (see the handler). */}
                    {props.currentTab === 'kanban' && (
                        <Hotkeys keyName={'ctrl+n,esc'} onKeyDown={onKeyDown} />
                    )}
                    {props.kanban.chosenBoardId ? (
                        <>
                            <Title>
                                {chosenBoard?.icon ? (
                                    <BoardMarkIcon
                                        icon={chosenBoard.icon}
                                        color={chosenMark!.visual.iconColor}
                                        size={22}
                                    />
                                ) : undefined}
                                <TitleText>{chosenBoard?.name}</TitleText>
                            </Title>
                            <Hint label={t('common.back')}>
                                <Button
                                    style={{ paddingLeft: 10, paddingRight: 10, marginLeft: 10 }}
                                    onClick={goBack}
                                    aria-label={t('common.back')}
                                >
                                    <IconComponent component={backIcon} />
                                </Button>
                            </Hint>
                            {props.boards[props.kanban.chosenBoardId]?.createdTime !== undefined ? (
                                <CreatedTime>
                                    {t('kanban.page.created')}:{' '}
                                    {formatTimeYmdHm(
                                        props.boards[props.kanban.chosenBoardId]!.createdTime!
                                    )}
                                </CreatedTime>
                            ) : undefined}
                        </>
                    ) : (
                        <>
                            <Title>
                                <TitleText>{t('kanban.page.overviewTitle')}</TitleText>
                            </Title>
                            <Hint label={t('kanban.page.addBoard')}>
                                <Button
                                    style={{
                                        paddingLeft: 10,
                                        paddingRight: 10,
                                        margin: '0 4px 0 16px',
                                    }}
                                    onClick={addBoard}
                                    id={'create-kanban-button'}
                                    data-tour={'create-kanban-button'}
                                    aria-label={t('kanban.page.addBoard')}
                                >
                                    <Icon type={'plus'} />
                                </Button>
                            </Hint>

                            <Label>{t('kanban.page.sortedBy')}</Label>
                            <Select
                                value={props.kanban.sortedBy}
                                onChange={props.setSortedBy}
                                style={{
                                    width: 140,
                                }}
                            >
                                <Option value="recent">{t('kanban.page.sortRecent')}</Option>
                                <Option value="created">{t('kanban.page.sortCreated')}</Option>
                                <Option value="alpha">{t('kanban.page.sortAlpha')}</Option>
                                {/* TODO: Due time */}
                                {/*<Option value="due">Due Time</Option>*/}
                                <Option value="spent">{t('kanban.page.sortSpent')}</Option>
                                <Option value="remaining">{t('kanban.page.sortRemaining')}</Option>
                            </Select>
                            <Hint
                                label={
                                    props.kanban.sortDirection === 'asc'
                                        ? t('kanban.page.ascending')
                                        : t('kanban.page.descending')
                                }
                            >
                                {/* Looks ~1px taller than the 32px Select on
                                    its left: antd 6 paints `defaultShadow`
                                    (`0 2px 0`, button/style/token.js) below
                                    the box, and a Select has no shadow. The
                                    heights and top edges match -- the extra
                                    pixels are paint-only. Do not "fix" this by
                                    changing the height or padding. */}
                                <Button
                                    style={{ width: 32, padding: 0, margin: '0 4px' }}
                                    onClick={toggleSortDirection}
                                    id={'sort-direction-button'}
                                    aria-label={
                                        props.kanban.sortDirection === 'asc'
                                            ? t('kanban.page.ascending')
                                            : t('kanban.page.descending')
                                    }
                                >
                                    <Icon
                                        type={props.kanban.sortDirection === 'asc' ? 'up' : 'down'}
                                    />
                                </Button>
                            </Hint>
                        </>
                    )}
                    <div className="header-right">
                        {props.kanban.chosenBoardId ? (
                            <>
                                <LabelButton>
                                    <Search
                                        enabled={props.currentTab === 'kanban'}
                                        setSearchStr={search}
                                        searchStr={props.kanban.searchReg}
                                        tags={getSuggestions}
                                        regex={searchRegex}
                                        onRegexToggle={setSearchRegex}
                                        regexInvalid={searchInvalid}
                                    />
                                    <HeaderSegmented>
                                        <Segmented
                                            shape="round"
                                            aria-label={t('kanban.page.cardView')}
                                            options={CARD_VIEW_OPTIONS.map((option) => ({
                                                value: option.value,
                                                label: (
                                                    <Hint label={t(option.tooltipKey)}>
                                                        <SegmentLabel
                                                            aria-label={t(option.tooltipKey)}
                                                        >
                                                            {option.icon}
                                                        </SegmentLabel>
                                                    </Hint>
                                                ),
                                            }))}
                                            value={getCardView(
                                                props.boards[props.kanban.chosenBoardId]
                                            )}
                                            onChange={(value) =>
                                                onCardViewChange(value as CardView)
                                            }
                                        />
                                    </HeaderSegmented>
                                    <Hint
                                        kind="live"
                                        label={t('kanban.unassigned.button', unassignedTotal)}
                                    >
                                        <Button
                                            style={{
                                                marginRight: 4,
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 6,
                                            }}
                                            aria-label={t(
                                                'kanban.unassigned.button',
                                                unassignedTotal
                                            )}
                                            onClick={() => setUnassignedOpen(true)}
                                        >
                                            <Icon type={'inbox'} />
                                            {unassignedTotal}
                                        </Button>
                                    </Hint>
                                    <PlayPauseButton
                                        showPlay={
                                            !(props.isFocusingOnChosenBoard && props.isTimerRunning)
                                        }
                                        onClick={choose}
                                    />
                                    <Hint label={t('kanban.page.editBoard')}>
                                        <Button
                                            shape={'circle'}
                                            icon={<Icon type={'setting'} />}
                                            onClick={showBoardSettingMenu}
                                            aria-label={t('kanban.page.editBoard')}
                                        />
                                    </Hint>
                                </LabelButton>
                            </>
                        ) : (
                            <LabelButton>
                                {/* Same bar as the open board's search, but it
                                    filters board names instead of cards. No
                                    `tags`: content tags belong to cards, not to
                                    the overview. */}
                                <Search
                                    enabled={props.currentTab === 'kanban'}
                                    setSearchStr={setOverviewKeyword}
                                    searchStr={overviewKeyword}
                                />
                                <HeaderSegmented>
                                    <Segmented
                                        shape="round"
                                        aria-label={t('kanban.page.boardScope')}
                                        value={showHidden ? 'hidden' : 'active'}
                                        onChange={(value) => setShowHidden(value === 'hidden')}
                                        options={[
                                            {
                                                value: 'active',
                                                label: (
                                                    <Hint label={t('kanban.page.activeBoards')}>
                                                        <SegmentLabel
                                                            aria-label={t(
                                                                'kanban.page.activeBoards'
                                                            )}
                                                        >
                                                            <Icon type="eye" />
                                                        </SegmentLabel>
                                                    </Hint>
                                                ),
                                            },
                                            {
                                                value: 'hidden',
                                                label: (
                                                    <Hint kind="live" label={hiddenBoardsLabel}>
                                                        <SegmentLabel
                                                            aria-label={hiddenBoardsLabel}
                                                        >
                                                            <Icon type="eye-invisible" />
                                                            {hiddenBoardCount > 0 ? (
                                                                <SegmentCount>
                                                                    {hiddenBoardCount}
                                                                </SegmentCount>
                                                            ) : null}
                                                        </SegmentLabel>
                                                    </Hint>
                                                ),
                                            },
                                        ]}
                                    />
                                </HeaderSegmented>
                                <HeaderSegmented>
                                    <Segmented
                                        shape="round"
                                        aria-label={t('kanban.page.viewMode')}
                                        value={showTable ? 'table' : 'board'}
                                        onChange={(value) => onShowTableChange(value === 'table')}
                                        options={[
                                            {
                                                value: 'board',
                                                label: (
                                                    <Hint label={t('kanban.page.boardView')}>
                                                        <SegmentLabel
                                                            aria-label={t('kanban.page.boardView')}
                                                        >
                                                            <Icon type="appstore" />
                                                        </SegmentLabel>
                                                    </Hint>
                                                ),
                                            },
                                            {
                                                value: 'table',
                                                label: (
                                                    <Hint label={t('kanban.page.tableView')}>
                                                        <SegmentLabel
                                                            aria-label={t('kanban.page.tableView')}
                                                        >
                                                            <Icon type="table" />
                                                        </SegmentLabel>
                                                    </Hint>
                                                ),
                                            },
                                        ]}
                                    />
                                </HeaderSegmented>
                                <Hint
                                    kind="live"
                                    label={t('kanban.boardless.button', boardlessTotal)}
                                >
                                    <Button
                                        style={{
                                            marginLeft: 4,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 6,
                                        }}
                                        aria-label={t('kanban.boardless.button', boardlessTotal)}
                                        onClick={() => setBoardlessOpen(true)}
                                    >
                                        <Icon type={'inbox'} />
                                        {boardlessTotal}
                                    </Button>
                                </Hint>
                            </LabelButton>
                        )}
                    </div>
                </Header>
                <Content
                    style={{
                        padding: 4,
                        height: `calc(100vh - ${TITLE_BAR_HEIGHT}px)`,
                    }}
                >
                    {/* Keep the overview mounted while a board is open. Going
                        back used to remount every brief card (13 boards = a
                        fresh waterfall measurement, one SVG chart per board,
                        antd buttons/badges, ...), which was the visible freeze
                        before the overview appeared. Hiding it keeps the board
                        view itself unchanged and makes "back" a display swap.
                        The grid ignores the 0-width measurements of a hidden
                        pane (see ResponsiveBoardGrid). */}
                    <div
                        style={{
                            display: props.kanban.chosenBoardId === undefined ? undefined : 'none',
                        }}
                    >
                        <Overview
                            showConfigById={showConfigById}
                            showTable={showTable}
                            showHidden={showHidden}
                            keyword={overviewKeyword}
                        />
                    </div>
                    {props.kanban.chosenBoardId === undefined ? null : (
                        <Board
                            boardId={props.kanban.chosenBoardId}
                            key={`${props.kanban.chosenBoardId}:${dragEpoch}`}
                        />
                    )}
                </Content>
                <EditKanbanForm
                    boardId={editingBoardId || ''}
                    boardName={editingBoardId ? props.boards[editingBoardId]?.name : undefined}
                    hidden={editingBoardId ? !!props.boards[editingBoardId]?.hidden : false}
                    icon={editingBoardId ? props.boards[editingBoardId]?.icon : undefined}
                    color={editingBoardId ? props.boards[editingBoardId]?.color : undefined}
                    colorStyle={
                        editingBoardId ? props.boards[editingBoardId]?.colorStyle : undefined
                    }
                    boards={props.boards}
                    form={boardForm}
                    visible={visible}
                    onSave={handleSave}
                    onCancel={handleCancel}
                    isCreating={!editingBoardId}
                    onDelete={onDelete}
                    nameValidator={boardNameValidator}
                    createdTime={
                        editingBoardId ? props.boards[editingBoardId]?.createdTime : undefined
                    }
                />
                {props.kanban.chosenBoardId === undefined ? null : (
                    <UnassignedPanel
                        boardId={props.kanban.chosenBoardId}
                        boardName={props.boards[props.kanban.chosenBoardId]?.name ?? ''}
                        open={unassignedOpen}
                        onClose={() => setUnassignedOpen(false)}
                        rows={unassignedRows}
                        total={unassignedTotal}
                        hasMore={unassignedHasMore}
                        loading={unassignedLoading}
                        failed={unassignedFailed}
                        loadingMore={unassignedLoadingMore}
                        onLoadMore={() => {
                            void loadMoreUnassigned();
                        }}
                        applyEdits={props.applyEdits}
                        cards={props.cards}
                        boards={props.boards}
                        loadRecord={loadUnassignedRecord}
                        chooseRecord={props.setChosenRecord}
                    />
                )}
                <BoardlessSessionsPanel
                    open={boardlessOpen}
                    onClose={() => setBoardlessOpen(false)}
                    rows={boardlessRows}
                    total={boardlessTotal}
                    hasMore={boardlessHasMore}
                    loading={boardlessLoading}
                    failed={boardlessFailed}
                    loadingMore={boardlessLoadingMore}
                    onLoadMore={() => {
                        void loadMoreBoardless();
                    }}
                    applyEdits={props.applyEdits}
                    cards={props.cards}
                    boards={props.boards}
                    loadRecord={loadBoardlessRecord}
                    chooseRecord={props.setChosenRecord}
                />
            </Layout>
        );
    },
    (prevProps, nextProps) => {
        return isShallowEqualByKeys(
            prevProps,
            nextProps,
            uiStateNames.concat([
                'isFocusingOnChosenBoard',
                'isTimerRunning',
                'currentTab',
                'chosenRecord',
            ])
        );
    }
);
