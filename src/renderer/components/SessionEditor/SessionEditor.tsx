import * as React from 'react';
import { Button, Checkbox, Segmented } from 'antd';
import styled from 'styled-components';
import { AppModal } from '../AppModal';
import { DAY_EDITOR_WIDTH, DIALOG_BODY_MAX_HEIGHT } from '../dialogLayout';
import { feedback } from '../feedback';
import { CardPicker } from '../Kanban/CardPicker';
import { PickerFooter } from '../Kanban/PickerFooter';
import { LAYER } from '../layers';
import { Hint } from '../../../components/common/Hint/Hint';
import { ProjectPicker } from '../Kanban/ProjectPicker';
import { useI18n } from '../../i18n';
import { __DEV__ } from '../../../config';
import { to2digits } from '../../utils';
import { reportDataFailure } from '../../errorReporting';
import { Loading } from '../utils/Loading';
import { PomodoroNumView } from '../Timer/PomodoroNumView';
import type { PomodoroRecord } from '../../monitor/type';
import type { CardsState } from '../Kanban/Card/action';
import type { KanbanBoardState } from '../Kanban/Board/action';
import type { SessionEdit, SessionEditsResult, SessionSummary } from '../../../shared/sessionEdits';

type Filter = 'all' | 'unassigned' | 'noProject';

/**
 * One row of the draft. Everything the dialog shows is local until Save, so a
 * misclick can be undone and the whole batch lands as one transaction.
 *
 * A session may be counted by more than one card in old data; the row shows the
 * first one and `originalCardIds` keeps the rest so an untouched row is never
 * silently collapsed.
 */
interface DraftRow {
    _id: string;
    startTime: number;
    spentTimeInHour: number;
    efficiency?: number;
    boardId?: string;
    cardId?: string;
    originalBoardId?: string;
    originalCardIds: string[];
    deleted: boolean;
}

/**
 * What the user changed on one row. Rows themselves are derived from
 * `props.sessions`, so replacing the list (a new card, a refreshed day) can
 * never leave an old row behind -- the bug a stored row array had.
 */
interface DraftDelta {
    /** `null` detaches; absent leaves the stored value. */
    cardId?: string | null;
    boardId?: string | null;
    deleted?: boolean;
}

const isEmptyDelta = (delta: DraftDelta): boolean =>
    delta.cardId === undefined && delta.boardId === undefined && !delta.deleted;

/**
 * The list, draft and save dialog shared by the History day editor, a card's
 * sessions, a board's unassigned list and the overview's projectless list.
 *
 * Callers differ only in data, copy and a few presentation props
 * (`showFilters`, `wideTime`, `initialLoading`). Before adding another boolean
 * or callback for one caller, prefer a variant or a row-config object: a pile
 * of flags on one component is what makes a shared dialog hard to reason about.
 */
export interface SessionEditorProps {
    open: boolean;
    /** Dialog title: a day for the History editor, a card name elsewhere. */
    title: string;
    /** Rows to show. Replacing it resets the draft when `listKey` changes. */
    sessions: SessionSummary[];
    /** Identifies the list (a card id, a day); a new value drops the draft. */
    listKey?: string;
    boards: KanbanBoardState;
    cards: CardsState;
    /** Copies the transaction's card/board state into the store. */
    applyEdits: (result: SessionEditsResult) => void;
    /** Opens the fullscreen Sankey overlay for one session. */
    chooseRecord: (record: PomodoroRecord) => void;
    /**
     * Reads one full record for the Sankey overlay. Omitted when `sessions`
     * already carries full records (the History editor); required when they
     * are summaries.
     */
    loadRecord?: (id: string) => Promise<PomodoroRecord | undefined>;
    /** Whether another page can be loaded; shows the button at the list end. */
    hasMore?: boolean;
    loadingMore?: boolean;
    /** Rows not loaded yet, for the button label. */
    remaining?: number;
    onLoadMore?: () => void;
    /** Formats a row's start time; `HH:mm` by default. */
    timeLabel?: (startTime: number) => string;
    /** Wider time column for a label that carries the date. */
    wideTime?: boolean;
    /** Empty-list text; the day editor's "no records on this day" by default. */
    emptyLabel?: string;
    /**
     * Whether to show the all / no-card / no-project switch. A card's session
     * list is already scoped to one card, so those two states only ever hold
     * draft rows there.
     */
    showFilters?: boolean;
    /** A first page is in flight; the empty text waits until it proves itself. */
    initialLoading?: boolean;
    onClose: () => void;
    /** Called after a successful transaction, before the dialog closes. */
    onSaved?: () => void;
}

type PickerState =
    { kind: 'project'; rowIds: string[] } | { kind: 'card'; rowIds: string[] } | undefined;

/**
 * Fixed height with the list on `flex: 1`, shared with the pickers opened from
 * here. See `DIALOG_BODY_HEIGHT`: the dialog stays this tall for any number of
 * sessions, so a short list leaves space below it rather than a panel that
 * changes size and a picker that no longer lines up with it.
 */
const Body = styled.div`
    display: flex;
    flex-direction: column;
    height: ${DIALOG_BODY_MAX_HEIGHT};
`;

const Toolbar = styled.div`
    display: flex;
    flex: none;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
`;

const Spacer = styled.div`
    flex: 1;
`;

const List = styled.div`
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    border-top: 1px solid var(--pl-border);
`;

const Row = styled.div<{ $deleted: boolean; $wideTime: boolean }>`
    display: grid;
    flex: none;
    grid-template-columns:
        28px 24px ${({ $wideTime }) => ($wideTime ? '132px' : '56px')} 64px
        minmax(110px, 1fr) minmax(110px, 1fr) 72px;
    align-items: center;
    gap: 8px;
    padding: 6px 4px;
    border-bottom: 1px solid var(--pl-border);
    font-size: 13px;
    opacity: ${({ $deleted }) => ($deleted ? 0.45 : 1)};
    text-decoration: ${({ $deleted }) => ($deleted ? 'line-through' : 'none')};
`;

const DotCell = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
`;

const Cell = styled.div`
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const LinkButton = styled.button`
    max-width: 100%;
    padding: 2px 4px;
    border: none;
    border-bottom: 1px dashed var(--pl-border);
    background: transparent;
    color: var(--pl-text);
    font-size: 13px;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover {
        background-color: var(--pl-bg-hover);
    }
`;

const Empty = styled.div`
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    padding: 24px;
    text-align: center;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

const LoadingState = styled.div`
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

const LoadMore = styled.div`
    display: flex;
    flex: none;
    justify-content: center;
    padding: 10px 0;
`;

const defaultTimeLabel = (timestamp: number): string => {
    const date = new Date(timestamp);
    return `${to2digits(date.getHours())}:${to2digits(date.getMinutes())}`;
};

/**
 * Reads which cards count each session. A card has no board of its own, and the
 * session has no card field: the reference only exists on the card.
 */
const indexCardsBySession = (cards: CardsState): Map<string, string[]> => {
    const index = new Map<string, string[]>();
    for (const card of Object.values(cards)) {
        for (const sessionId of card.sessionIds ?? []) {
            const entry = index.get(sessionId);
            if (entry === undefined) {
                index.set(sessionId, [card._id]);
            } else if (!entry.includes(card._id)) {
                entry.push(card._id);
            }
        }
    }
    return index;
};

export const SessionEditor = (props: SessionEditorProps) => {
    const { t } = useI18n();
    const [draft, setDraft] = React.useState<Map<string, DraftDelta>>(new Map());
    const [selected, setSelected] = React.useState<Set<string>>(new Set());
    const [filter, setFilter] = React.useState<Filter>('all');
    const [picker, setPicker] = React.useState<PickerState>(undefined);
    const [saving, setSaving] = React.useState(false);

    const lastListKey = React.useRef<string | undefined>(undefined);
    const wasOpen = React.useRef(false);
    /**
     * The draft is only reset, never rebuilt row by row: rows are derived from
     * `props.sessions`, so a replaced list (another card, a day that reloaded)
     * cannot keep rows that are no longer in it, while a page appended by
     * "load more" keeps every check and pick already made.
     */
    React.useEffect(() => {
        if (!props.open) {
            wasOpen.current = false;
            lastListKey.current = undefined;
            setDraft(new Map());
            setSelected(new Set());
            setPicker(undefined);
            return;
        }
        if (!wasOpen.current || lastListKey.current !== props.listKey) {
            wasOpen.current = true;
            lastListKey.current = props.listKey;
            setDraft(new Map());
            setSelected(new Set());
            setFilter('all');
            setPicker(undefined);
        }
    }, [props.open, props.listKey]);

    const cardIndex = React.useMemo(() => indexCardsBySession(props.cards), [props.cards]);

    const rows: DraftRow[] = React.useMemo(
        () =>
            props.sessions.map((session) => {
                const delta = draft.get(session._id);
                const originalCardIds = cardIndex.get(session._id) ?? [];
                return {
                    _id: session._id,
                    startTime: session.startTime,
                    spentTimeInHour: session.spentTimeInHour,
                    efficiency: session.efficiency,
                    boardId:
                        delta?.boardId !== undefined
                            ? (delta.boardId ?? undefined)
                            : session.boardId,
                    cardId:
                        delta?.cardId !== undefined
                            ? (delta.cardId ?? undefined)
                            : originalCardIds[0],
                    originalBoardId: session.boardId,
                    originalCardIds,
                    deleted: delta?.deleted === true,
                };
            }),
        [props.sessions, draft, cardIndex]
    );

    const cardTitle = React.useCallback(
        (cardId?: string): string => {
            if (cardId === undefined) {
                return t('history.sessionEditor.unassignedCard');
            }
            return props.cards[cardId]?.title ?? t('history.sessionEditor.unassignedCard');
        },
        [props.cards, t]
    );

    const boardTitle = (boardId?: string): string => {
        if (boardId === undefined) {
            return t('history.sessionEditor.noProjectValue');
        }
        return props.boards[boardId]?.name ?? t('history.sessionEditor.unknownProject');
    };

    const isDirty = React.useMemo(
        () =>
            rows.some(
                (row) =>
                    row.deleted ||
                    row.boardId !== row.originalBoardId ||
                    row.cardId !== row.originalCardIds[0]
            ),
        [rows]
    );

    const visibleRows = React.useMemo(() => {
        switch (filter) {
            case 'unassigned':
                return rows.filter((row) => row.cardId === undefined);
            case 'noProject':
                return rows.filter((row) => row.boardId === undefined);
            default:
                return rows;
        }
    }, [rows, filter]);

    const openRecord = async (id: string): Promise<void> => {
        if (props.loadRecord !== undefined) {
            const record = await props.loadRecord(id);
            if (record === undefined) {
                // The row still names a session the table does not have: a
                // data-integrity problem the user cannot act on, so it goes to
                // data.log as well as to a notice rather than a toast.
                reportDataFailure(
                    'kanban.session-record-missing',
                    new Error('session record not found'),
                    // Which list the row belonged to: the dialog is shared, so
                    // the scope alone would not say where the row came from.
                    { _id: id, list: props.listKey },
                    { notify: true, description: t('history.sessionEditor.recordMissing') }
                );
                return;
            }
            props.chooseRecord(record);
            return;
        }
        // The History editor passes full records; the draft only keeps the
        // fields it writes, so the record has to come from the same page.
        const full = props.sessions.find((session) => session._id === id);
        if (full !== undefined) {
            props.chooseRecord(full as PomodoroRecord);
        }
    };

    const targets = React.useMemo(
        () => rows.filter((row) => selected.has(row._id) && !row.deleted).map((row) => row._id),
        [rows, selected]
    );

    // A card belongs to one board, so a batch card pick only makes sense when
    // every selected record is already in the same project.
    const batchBoardId = React.useMemo(() => {
        if (targets.length === 0) {
            return undefined;
        }
        const boards = new Set(targets.map((id) => rows.find((row) => row._id === id)?.boardId));
        if (boards.size !== 1) {
            return undefined;
        }
        return Array.from(boards)[0];
    }, [targets, rows]);

    const applyProject = (boardId?: string): void => {
        if (picker?.kind !== 'project') {
            return;
        }
        const ids = new Set(picker.rowIds);
        setDraft((current) => {
            const next = new Map(current);
            for (const id of ids) {
                const row = rows.find((candidate) => candidate._id === id);
                const previous = next.get(id) ?? {};
                // Going back to the original project restores its original
                // card; a different project drops the card (it cannot follow).
                const sameBoard = boardId === row?.originalBoardId;
                next.set(id, {
                    ...previous,
                    boardId: boardId ?? null,
                    cardId: sameBoard ? undefined : null,
                });
            }
            return next;
        });
        setPicker(undefined);
    };

    const applyCard = (cardId?: string): void => {
        if (picker?.kind !== 'card') {
            return;
        }
        setDraft((current) => {
            const next = new Map(current);
            for (const id of picker.rowIds) {
                next.set(id, { ...(next.get(id) ?? {}), cardId: cardId ?? null });
            }
            return next;
        });
        setPicker(undefined);
    };

    const toggleDelete = (id: string): void => {
        setDraft((current) => {
            const next = new Map(current);
            const previous = next.get(id) ?? {};
            if (previous.deleted) {
                const restored = { ...previous, deleted: false };
                if (isEmptyDelta(restored)) {
                    next.delete(id);
                } else {
                    next.set(id, restored);
                }
            } else {
                next.set(id, { ...previous, deleted: true });
            }
            return next;
        });
        // A deleted row is no longer a batch target; keeping it checked would
        // make the "selected" count disagree with what Save will apply.
        setSelected((current) => {
            if (!current.has(id)) {
                return current;
            }
            const next = new Set(current);
            next.delete(id);
            return next;
        });
    };

    const toggleSelected = (id: string): void => {
        setSelected((current) => {
            const next = new Set(current);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const toggleSelectAll = (): void => {
        const eligible = visibleRows.filter((row) => !row.deleted).map((row) => row._id);
        const allSelected = eligible.length > 0 && eligible.every((id) => selected.has(id));
        setSelected(allSelected ? new Set() : new Set(eligible));
    };

    const buildEdits = (): SessionEdit[] => {
        const edits: SessionEdit[] = [];
        for (const row of rows) {
            if (row.deleted) {
                edits.push({ _id: row._id, delete: true });
                continue;
            }

            const edit: SessionEdit = { _id: row._id };
            let changed = false;
            if (row.boardId !== row.originalBoardId) {
                edit.boardId = row.boardId ?? null;
                changed = true;
            }
            if (row.cardId !== row.originalCardIds[0]) {
                edit.cardId = row.cardId ?? null;
                changed = true;
            }
            if (changed) {
                edits.push(edit);
            }
        }
        return edits;
    };

    const requestClose = (): void => {
        if (!isDirty) {
            props.onClose();
            return;
        }
        feedback.confirm({
            kind: 'warning',
            title: t('history.sessionEditor.discardTitle'),
            content: t('history.sessionEditor.discardBody'),
            onOk: props.onClose,
        });
    };

    const onSave = (): void => {
        const edits = buildEdits();
        if (edits.length === 0) {
            feedback.toast({ kind: 'info', content: t('history.sessionEditor.nothingToSave') });
            return;
        }

        const deleted = edits.filter((edit) => edit.delete).length;
        feedback.confirm({
            kind: 'warning',
            title: t('history.sessionEditor.confirmTitle'),
            content: t('history.sessionEditor.confirmBody', edits.length - deleted, deleted),
            onOk: async () => {
                setSaving(true);
                try {
                    const result = await window.api.applySessionEdits(edits);
                    // The store is what this dialog reads its card column from,
                    // so the transaction has to land there too -- otherwise the
                    // next open shows the old cards until a restart.
                    props.applyEdits(result);
                    feedback.toast({ kind: 'success', content: t('history.sessionEditor.saved') });
                    setDraft(new Map());
                    setSelected(new Set());
                    props.onSaved?.();
                    props.onClose();
                } catch (error) {
                    const detail = error instanceof Error ? error.message : String(error);
                    feedback.alert({
                        kind: 'error',
                        title: t('history.sessionEditor.saveFailed', detail),
                    });
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    const formatTime = props.timeLabel ?? defaultTimeLabel;

    return (
        <>
            <AppModal
                open={props.open}
                width={DAY_EDITOR_WIDTH}
                title={props.title}
                onCancel={requestClose}
                /* Pinned to the base layer: antd v6 raises a modal opened from
                   another modal (+100 per level), which would put this dialog
                   above the Sankey chart (1050) and the pickers (1100). */
                zIndex={LAYER.modal}
                /* The button row belongs to the fixed-height body, not to
                   antd's footer: the pickers keep their buttons inside their
                   body, and only matching that structure keeps both dialogs
                   the same height. */
                footer={null}
            >
                <Body>
                    <Toolbar>
                        {props.showFilters === false ? undefined : (
                            <Segmented<Filter>
                                value={filter}
                                onChange={setFilter}
                                options={[
                                    { label: t('history.sessionEditor.all'), value: 'all' },
                                    {
                                        label: t('history.sessionEditor.unassigned'),
                                        value: 'unassigned',
                                    },
                                    {
                                        label: t('history.sessionEditor.noProject'),
                                        value: 'noProject',
                                    },
                                ]}
                            />
                        )}
                        <Button size="small" onClick={toggleSelectAll}>
                            {t('history.sessionEditor.selectAll')}
                        </Button>
                        <span style={{ fontSize: 12, color: 'var(--pl-text-secondary)' }}>
                            {t('history.sessionEditor.selected', selected.size)}
                        </span>
                        <Spacer />
                        <Button
                            size="small"
                            disabled={targets.length === 0}
                            onClick={() => setPicker({ kind: 'project', rowIds: targets })}
                        >
                            {t('history.sessionEditor.batchProject')}
                        </Button>
                        <Button
                            size="small"
                            disabled={targets.length === 0 || batchBoardId === undefined}
                            title={
                                targets.length > 0 && batchBoardId === undefined
                                    ? t('history.sessionEditor.batchCardNeedsBoard')
                                    : undefined
                            }
                            onClick={() => setPicker({ kind: 'card', rowIds: targets })}
                        >
                            {t('history.sessionEditor.batchCard')}
                        </Button>
                    </Toolbar>
                    <List>
                        {visibleRows.length === 0 ? (
                            props.initialLoading ? (
                                <LoadingState role="status">
                                    <Loading hideBackground />
                                    <span>{t('history.sessionEditor.loading')}</span>
                                </LoadingState>
                            ) : (
                                <Empty role="status">
                                    {props.emptyLabel ?? t('history.sessionEditor.empty')}
                                </Empty>
                            )
                        ) : (
                            visibleRows.map((row) => (
                                <Row
                                    key={row._id}
                                    $deleted={row.deleted}
                                    $wideTime={!!props.wideTime}
                                >
                                    <Checkbox
                                        checked={selected.has(row._id)}
                                        disabled={row.deleted}
                                        aria-label={t(
                                            'history.sessionEditor.selectRow',
                                            formatTime(row.startTime)
                                        )}
                                        onChange={() => toggleSelected(row._id)}
                                    />
                                    <DotCell>
                                        <PomodoroNumView
                                            pomodoros={[
                                                {
                                                    _id: row._id,
                                                    startTime: row.startTime,
                                                    efficiency: row.efficiency,
                                                } as PomodoroRecord,
                                            ]}
                                            showNum={false}
                                            inline
                                            startTimeLabel={formatTime}
                                            chooseRecord={() => {
                                                void openRecord(row._id);
                                            }}
                                        />
                                    </DotCell>
                                    <Cell>{formatTime(row.startTime)}</Cell>
                                    <Cell>{row.spentTimeInHour.toFixed(2)}h</Cell>
                                    <Cell>
                                        <Hint kind="live" label={boardTitle(row.boardId)}>
                                            <LinkButton
                                                type="button"
                                                onClick={() =>
                                                    setPicker({
                                                        kind: 'project',
                                                        rowIds: [row._id],
                                                    })
                                                }
                                            >
                                                {boardTitle(row.boardId)}
                                            </LinkButton>
                                        </Hint>
                                    </Cell>
                                    <Cell>
                                        <Hint kind="live" label={cardTitle(row.cardId)}>
                                            <LinkButton
                                                type="button"
                                                onClick={() => {
                                                    // A card belongs to a board: without a
                                                    // project there is nothing to pick from,
                                                    // so send the user to the project first.
                                                    setPicker(
                                                        row.boardId === undefined
                                                            ? { kind: 'project', rowIds: [row._id] }
                                                            : { kind: 'card', rowIds: [row._id] }
                                                    );
                                                }}
                                            >
                                                {row.cardId === undefined
                                                    ? t('history.sessionEditor.unassignedCard')
                                                    : row.originalCardIds.length > 1 &&
                                                        row.cardId === row.originalCardIds[0]
                                                      ? t(
                                                            'history.sessionEditor.cardMore',
                                                            cardTitle(row.cardId),
                                                            row.originalCardIds.length - 1
                                                        )
                                                      : cardTitle(row.cardId)}
                                            </LinkButton>
                                        </Hint>
                                    </Cell>
                                    <Button
                                        size="small"
                                        type="text"
                                        onClick={() => toggleDelete(row._id)}
                                    >
                                        {row.deleted
                                            ? t('history.sessionEditor.undoDelete')
                                            : t('history.sessionEditor.delete')}
                                    </Button>
                                </Row>
                            ))
                        )}
                        {props.hasMore ? (
                            <LoadMore>
                                <Button
                                    size="small"
                                    loading={props.loadingMore}
                                    onClick={props.onLoadMore}
                                >
                                    {props.remaining !== undefined && props.remaining > 0
                                        ? t(
                                              'history.sessionEditor.loadMoreRemaining',
                                              props.remaining
                                          )
                                        : t('history.sessionEditor.loadMore')}
                                </Button>
                            </LoadMore>
                        ) : undefined}
                    </List>
                    <PickerFooter>
                        <Button onClick={requestClose}>{t('history.sessionEditor.cancel')}</Button>
                        <Button type="primary" loading={saving} onClick={onSave}>
                            {t('history.sessionEditor.save')}
                        </Button>
                    </PickerFooter>
                </Body>
            </AppModal>

            {/*
             * Siblings of the editor dialog, never its children: these open on
             * top of it, and nesting one dialog inside another makes the inner
             * one's clicks bubble through the outer dialog's tree.
             */}
            <ProjectPicker
                open={picker?.kind === 'project'}
                /* A session with no project is hard to find again (the day
                   editor is the only place that lists it), so production does
                   not offer the action; development keeps it for testing. */
                allowNone={__DEV__}
                value={
                    picker?.kind === 'project' && picker.rowIds.length === 1
                        ? rows.find((row) => row._id === picker.rowIds[0])?.boardId
                        : undefined
                }
                onPick={applyProject}
                onClose={() => setPicker(undefined)}
            />
            <CardPicker
                open={picker?.kind === 'card'}
                boardId={
                    picker?.kind === 'card' && picker.rowIds.length === 1
                        ? rows.find((row) => row._id === picker.rowIds[0])?.boardId
                        : batchBoardId
                }
                value={
                    picker?.kind === 'card' && picker.rowIds.length === 1
                        ? rows.find((row) => row._id === picker.rowIds[0])?.cardId
                        : undefined
                }
                onPick={applyCard}
                onClose={() => setPicker(undefined)}
            />
        </>
    );
};
