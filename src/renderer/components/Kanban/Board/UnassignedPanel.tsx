import * as React from 'react';
import { Button, Checkbox } from 'antd';
import styled from 'styled-components';
import { AppModal } from '../../AppModal';
import { DAY_EDITOR_WIDTH, DIALOG_BODY_MAX_HEIGHT } from '../../dialogLayout';
import { LAYER } from '../../layers';
import { CardPicker } from '../CardPicker';
import { PickerFooter } from '../PickerFooter';
import { ProjectPicker } from '../ProjectPicker';
import { feedback } from '../../feedback';
import { useI18n } from '../../../i18n';
import { Hint } from '../../../../components/common/Hint/Hint';
import { reportDataFailure } from '../../../errorReporting';
import { formatDayTime } from '../../../utils';
import { PomodoroNumView } from '../../Timer/PomodoroNumView';
import type { PomodoroRecord } from '../../../monitor/type';
import type { CardsState } from '../Card/action';
import type { KanbanBoardState } from '../Board/action';
import type { SessionEdit, SessionEditsResult } from '../../../../shared/sessionEdits';
import type { UnassignedSessionSummary } from '../../../../shared/sessionEdits';

export interface UnassignedPanelProps {
    boardId: string;
    boardName: string;
    open: boolean;
    onClose: () => void;
    /** The page's unassigned list, read by `useUnassignedSessions`. */
    rows: UnassignedSessionSummary[];
    total: number;
    hasMore: boolean;
    loadingMore: boolean;
    onLoadMore: () => void;
    /** Re-reads the list after a successful assignment. */
    onSaved: () => void;
    /** Copies the transaction's card state back into the store. */
    applyEdits?: (result: SessionEditsResult) => void;
    cards: CardsState;
    /** Names a row's project, and the choices in the project picker. */
    boards: KanbanBoardState;
    /** Reads one session with its app detail; the list rows are summaries. */
    loadRecord: (id: string) => Promise<PomodoroRecord | undefined>;
    /** Opens the fullscreen Sankey overlay for that session. */
    chooseRecord: (record: PomodoroRecord) => void;
}

/** What the dialog shows for one row until Save; absent means "unchanged". */
interface DraftRow {
    cardId?: string;
    /** `null` detaches the project; absent means "still the board's own". */
    boardId?: string | null;
    deleted: boolean;
}

/**
 * Same frame as the History day editor: a fixed height with the list on
 * `flex: 1`, so the card picker opened from here is neither taller nor shorter
 * than this dialog. See `DIALOG_BODY_HEIGHT`.
 */
const Body = styled.div`
    display: flex;
    flex-direction: column;
    height: ${DIALOG_BODY_MAX_HEIGHT};
`;

const PanelHint = styled.p`
    flex: none;
    margin: 0 0 12px;
    font-size: 12px;
    color: var(--pl-text-secondary);
`;

const Toolbar = styled.div`
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
`;

const Spacer = styled.div`
    flex: 1;
`;

const List = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    border-top: 1px solid var(--pl-border);
`;

/**
 * Same skeleton as the History day editor (the two are one click apart in the
 * user's head), minus the project column: every row here already has a board.
 */
const Row = styled.div<{ $deleted: boolean }>`
    display: grid;
    grid-template-columns: 28px 24px 132px 64px minmax(110px, 1fr) minmax(110px, 1fr) 72px;
    align-items: center;
    gap: 8px;
    padding: 6px 4px;
    border-bottom: 1px solid var(--pl-border);
    font-size: 13px;
    opacity: ${({ $deleted }) => ($deleted ? 0.45 : 1)};
    text-decoration: ${({ $deleted }) => ($deleted ? 'line-through' : 'none')};
`;

const Cell = styled.div`
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const DotCell = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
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

const LoadMore = styled.div`
    display: flex;
    flex: none;
    justify-content: center;
    padding: 10px 0;
`;

/**
 * The board's "unassigned pomodoros" dialog.
 *
 * It shares `PomodoroNumView`, `CardPicker` and `applySessionEdits` with the
 * History day editor, so both entry points behave the same: card picks and
 * deletion marks are drafts until Save, and closing with unsaved changes asks
 * first. The pomodoro dot opens the same Sankey overlay the History dot does.
 */
export const UnassignedPanel = (props: UnassignedPanelProps) => {
    const { t } = useI18n();
    const [selected, setSelected] = React.useState<Set<string>>(new Set());
    /** Card picks and deletion marks, applied only on Save. */
    const [draft, setDraft] = React.useState<Map<string, DraftRow>>(new Map());
    const [pickerFor, setPickerFor] = React.useState<string[] | undefined>(undefined);
    const [projectPickerFor, setProjectPickerFor] = React.useState<string[] | undefined>(undefined);
    const [saving, setSaving] = React.useState(false);

    React.useEffect(() => {
        if (!props.open) {
            setSelected(new Set());
            setDraft(new Map());
        }
    }, [props.open]);

    const isDeleted = (id: string): boolean => draft.get(id)?.deleted === true;
    const cardIdOf = (id: string): string | undefined => draft.get(id)?.cardId;
    /** The row's project: the board's own until the draft names another. */
    const boardIdOf = (id: string): string | null => {
        const picked = draft.get(id)?.boardId;
        return picked !== undefined ? picked : props.boardId;
    };

    const cardTitle = (cardId: string): string =>
        props.cards[cardId]?.title ?? t('kanban.unassigned.noCard');

    const boardTitle = (boardId: string | null): string => {
        if (boardId === null) {
            return t('history.sessionEditor.noProjectValue');
        }
        return props.boards[boardId]?.name ?? t('history.sessionEditor.unknownProject');
    };

    const applyProject = (boardId?: string): void => {
        if (projectPickerFor === undefined) {
            return;
        }
        const next = boardId ?? null;
        setDraft((current) => {
            const result = new Map(current);
            for (const id of projectPickerFor) {
                const previous = result.get(id) ?? { deleted: false };
                // A card cannot follow the session to another board.
                result.set(id, { ...previous, boardId: next, cardId: undefined });
            }
            return result;
        });
        setProjectPickerFor(undefined);
    };

    const toggle = (id: string): void => {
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

    const selectable = props.rows.filter((row) => !isDeleted(row._id));
    const allSelected = selectable.length > 0 && selectable.every((row) => selected.has(row._id));
    const toggleSelectAll = (): void => {
        setSelected(allSelected ? new Set() : new Set(selectable.map((row) => row._id)));
    };

    const toggleDelete = (id: string): void => {
        setDraft((current) => {
            const next = new Map(current);
            const previous = next.get(id) ?? { deleted: false };
            if (previous.deleted) {
                // Back to the stored state: a row that never had a pick or a
                // project change needs no draft entry at all.
                const restored = { ...previous, deleted: false };
                if (restored.cardId === undefined && restored.boardId === undefined) {
                    next.delete(id);
                } else {
                    next.set(id, restored);
                }
            } else {
                next.set(id, { ...previous, deleted: true });
            }
            return next;
        });
        setSelected((current) => {
            if (!current.has(id)) {
                return current;
            }
            const next = new Set(current);
            next.delete(id);
            return next;
        });
    };

    const applyCard = (cardId?: string): void => {
        if (pickerFor === undefined) {
            return;
        }
        setDraft((current) => {
            const next = new Map(current);
            for (const id of pickerFor) {
                const previous = next.get(id) ?? { deleted: false };
                if (cardId === undefined) {
                    // "No card" is this list's normal state, so it clears the
                    // pick; the row keeps a project change if it has one.
                    const cleared = { ...previous, cardId: undefined };
                    if (cleared.deleted === false && cleared.boardId === undefined) {
                        next.delete(id);
                    } else {
                        next.set(id, cleared);
                    }
                } else {
                    next.set(id, { ...previous, cardId });
                }
            }
            return next;
        });
        setPickerFor(undefined);
    };

    const openSankey = async (id: string): Promise<void> => {
        const record = await props.loadRecord(id);
        if (record === undefined) {
            // The list still names the session but the table does not have it:
            // a data-integrity problem the user cannot act on, so it goes to
            // data.log as well as to a notice instead of a vanishing toast.
            reportDataFailure(
                'kanban.session-record-missing',
                new Error('session record not found'),
                { _id: id },
                { notify: true, description: t('kanban.unassigned.recordMissing') }
            );
            return;
        }
        props.chooseRecord(record);
    };

    const requestClose = (): void => {
        if (draft.size === 0) {
            props.onClose();
            return;
        }
        feedback.confirm({
            title: t('kanban.unassigned.discardTitle'),
            content: t('kanban.unassigned.discardBody'),
            onOk: props.onClose,
        });
    };

    const save = (): void => {
        const edits: SessionEdit[] = [];
        let deletedCount = 0;
        for (const [id, row] of draft) {
            if (row.deleted) {
                edits.push({ _id: id, delete: true });
                deletedCount += 1;
                continue;
            }

            const edit: SessionEdit = { _id: id };
            let changed = false;
            const targetBoard = boardIdOf(id);
            if (targetBoard !== props.boardId) {
                edit.boardId = targetBoard;
                changed = true;
            }
            if (row.cardId !== undefined) {
                edit.cardId = row.cardId;
                changed = true;
            }
            if (changed) {
                edits.push(edit);
            }
        }
        if (edits.length === 0) {
            feedback.toast({ kind: 'info', content: t('kanban.unassigned.nothingToSave') });
            return;
        }

        feedback.confirm({
            title: t('kanban.unassigned.confirmTitle'),
            content: t('kanban.unassigned.confirmBody', edits.length - deletedCount, deletedCount),
            onOk: async () => {
                setSaving(true);
                try {
                    const result = await window.api.applySessionEdits(edits);
                    props.applyEdits?.(result);
                    feedback.toast({ kind: 'success', content: t('kanban.unassigned.saved') });
                    setDraft(new Map());
                    setSelected(new Set());
                    props.onSaved();
                } catch (error) {
                    const detail = error instanceof Error ? error.message : String(error);
                    feedback.alert({
                        kind: 'error',
                        title: t('kanban.unassigned.saveFailed', detail),
                    });
                } finally {
                    setSaving(false);
                }
            },
        });
    };

    return (
        <>
            <AppModal
                title={t('kanban.unassigned.title', props.boardName)}
                width={DAY_EDITOR_WIDTH}
                open={props.open}
                /* Pinned below the Sankey chart (1050) and the pickers (1100);
                   antd v6 would otherwise place the modal at 1100. */
                zIndex={LAYER.modal}
                onCancel={requestClose}
                /* Buttons live inside the fixed-height body, exactly as in the
                   day editor and the pickers. */
                footer={null}
            >
                <Body>
                    <PanelHint>{t('kanban.unassigned.hint')}</PanelHint>
                    {props.rows.length === 0 ? (
                        <Empty>{t('kanban.unassigned.empty')}</Empty>
                    ) : (
                        <>
                            <Toolbar>
                                <Button size="small" onClick={toggleSelectAll}>
                                    {t('kanban.unassigned.selectAll')}
                                </Button>
                                <span style={{ fontSize: 12, color: 'var(--pl-text-secondary)' }}>
                                    {t('kanban.unassigned.selected', selected.size)}
                                </span>
                                <Spacer />
                                <Button
                                    size="small"
                                    disabled={selected.size === 0}
                                    onClick={() => setProjectPickerFor(Array.from(selected))}
                                >
                                    {t('kanban.unassigned.batchProject')}
                                </Button>
                                <Button
                                    size="small"
                                    disabled={selected.size === 0}
                                    onClick={() => setPickerFor(Array.from(selected))}
                                >
                                    {t('kanban.unassigned.assignTo')}
                                </Button>
                            </Toolbar>
                            <List>
                                {props.rows.map((row) => (
                                    <Row key={row._id} $deleted={isDeleted(row._id)}>
                                        <Checkbox
                                            checked={selected.has(row._id)}
                                            disabled={isDeleted(row._id)}
                                            aria-label={t(
                                                'kanban.unassigned.selectRow',
                                                formatDayTime(row.startTime)
                                            )}
                                            onChange={() => toggle(row._id)}
                                        />
                                        <DotCell>
                                            <PomodoroNumView
                                                pomodoros={[
                                                    {
                                                        _id: row._id,
                                                        startTime: row.startTime,
                                                    } as PomodoroRecord,
                                                ]}
                                                showNum={false}
                                                inline
                                                startTimeLabel={formatDayTime}
                                                chooseRecord={() => {
                                                    void openSankey(row._id);
                                                }}
                                            />
                                        </DotCell>
                                        <Cell>{formatDayTime(row.startTime)}</Cell>
                                        <Cell>{row.spentTimeInHour.toFixed(2)}h</Cell>
                                        <Cell>
                                            <Hint
                                                kind="live"
                                                label={boardTitle(boardIdOf(row._id))}
                                            >
                                                <LinkButton
                                                    type="button"
                                                    disabled={isDeleted(row._id)}
                                                    onClick={() => setProjectPickerFor([row._id])}
                                                >
                                                    {boardTitle(boardIdOf(row._id))}
                                                </LinkButton>
                                            </Hint>
                                        </Cell>
                                        <Cell>
                                            <Hint
                                                kind="live"
                                                label={
                                                    cardIdOf(row._id) === undefined
                                                        ? t('kanban.unassigned.noCard')
                                                        : cardTitle(cardIdOf(row._id)!)
                                                }
                                            >
                                                <LinkButton
                                                    type="button"
                                                    disabled={isDeleted(row._id)}
                                                    onClick={() => setPickerFor([row._id])}
                                                >
                                                    {cardIdOf(row._id) === undefined
                                                        ? t('kanban.unassigned.noCard')
                                                        : cardTitle(cardIdOf(row._id)!)}
                                                </LinkButton>
                                            </Hint>
                                        </Cell>
                                        <Button
                                            size="small"
                                            type="text"
                                            onClick={() => toggleDelete(row._id)}
                                        >
                                            {isDeleted(row._id)
                                                ? t('kanban.unassigned.undoDelete')
                                                : t('kanban.unassigned.delete')}
                                        </Button>
                                    </Row>
                                ))}
                            </List>
                            {props.hasMore ? (
                                <LoadMore>
                                    <Button
                                        size="small"
                                        loading={props.loadingMore}
                                        onClick={props.onLoadMore}
                                    >
                                        {t(
                                            'history.sessionEditor.loadMoreRemaining',
                                            props.total - props.rows.length
                                        )}
                                    </Button>
                                </LoadMore>
                            ) : undefined}
                        </>
                    )}
                    <PickerFooter>
                        <Button onClick={requestClose}>{t('kanban.unassigned.cancel')}</Button>
                        <Button type="primary" loading={saving} onClick={save}>
                            {t('kanban.unassigned.save')}
                        </Button>
                    </PickerFooter>
                </Body>
            </AppModal>
            <CardPicker
                open={pickerFor !== undefined}
                boardId={
                    pickerFor !== undefined && pickerFor.length === 1
                        ? (boardIdOf(pickerFor[0]) ?? undefined)
                        : props.boardId
                }
                value={
                    pickerFor !== undefined && pickerFor.length === 1
                        ? cardIdOf(pickerFor[0])
                        : undefined
                }
                onPick={applyCard}
                onClose={() => setPickerFor(undefined)}
            />
            <ProjectPicker
                open={projectPickerFor !== undefined}
                value={
                    projectPickerFor !== undefined && projectPickerFor.length === 1
                        ? (boardIdOf(projectPickerFor[0]) ?? undefined)
                        : undefined
                }
                onPick={applyProject}
                onClose={() => setProjectPickerFor(undefined)}
            />
        </>
    );
};
