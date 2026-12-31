import * as React from 'react';
import { Button, Input, Select } from 'antd';
import styled from 'styled-components';
import { connect } from 'react-redux';
import { AppModal } from '../AppModal';
import { useI18n } from '../../i18n';
import { DAY_EDITOR_WIDTH, DIALOG_BODY_MAX_HEIGHT } from '../dialogLayout';
import { PickerFooter } from './PickerFooter';
import { Hint } from '../../../components/common/Hint/Hint';
import type { RootState } from '../../reducers';
import type { KanbanBoard } from './type';
import { LAYER } from '../layers';
import { useThemeTokens } from '../../theme/useThemeTokens';
import { createBoardMarkColorOf } from '../../../components/Visualization/boardColors';
import { BoardMarkIcon, resolveBoardMark } from './boardMarks';

const { Option } = Select;

type SortBy = 'created' | 'visited' | 'name';

export interface BoardPickerProps {
    open: boolean;
    /** Currently selected board, highlighted in the grid. */
    value?: string;
    /** `undefined` means "no board": the session drops its board. */
    onPick: (boardId?: string) => void;
    onClose: () => void;
    zIndex?: number;
    /**
     * Whether to offer the "no board" button. Off by default: a session
     * without a board is hard to find again, so only the caller that knows
     * the context should hand it out. Moving a card always needs a
     * destination board, so the move dialog leaves it off too.
     */
    allowNone?: boolean;
    /**
     * Overrides the label of that button. A filter's "nothing picked" means
     * "all boards" rather than "no board", and calling it the latter
     * would promise the sessions lose their board. Defaults to "No board".
     */
    noneLabel?: string;
    /**
     * Fired once the close transition has finished (not on open). A filter
     * that reloads a heavy page on pick can apply the pick here, so that
     * render does not hold up the dialog's close frame.
     */
    onClosed?: () => void;
}

export interface BoardPickerBodyProps {
    value?: string;
    onPick: (boardId?: string) => void;
    onCancel: () => void;
    allowNone?: boolean;
    noneLabel?: string;
}

interface BodyProps extends BoardPickerBodyProps {
    boards: { [id: string]: KanbanBoard };
}

/**
 * The body carries the button row and a fixed height: `DIALOG_BODY_HEIGHT`
 * makes it exactly as tall as the day editor (and the other pickers) it opens
 * over, so no band of the dialog underneath shows past its bottom edge.
 */
const Body = styled.div`
    display: flex;
    flex-direction: column;
    height: ${DIALOG_BODY_MAX_HEIGHT};
`;

const Toolbar = styled.div`
    display: flex;
    flex: none;
    gap: 8px;
    margin-bottom: 12px;
`;

const Grid = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    align-content: start;
    gap: 8px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 2px;
`;

const BoardOption = styled.button<{ $selected: boolean; $hidden: boolean; $tint?: string }>`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 4px;
    border: 1px solid ${({ $selected }) => ($selected ? 'transparent' : 'var(--pl-border)')};
    background-color: ${({ $selected, $tint }) =>
        $selected ? 'var(--pl-accent)' : ($tint ?? 'var(--pl-bg-elevated)')};
    color: ${({ $selected }) => ($selected ? 'var(--pl-on-accent)' : 'var(--pl-text)')};
    font-size: 13px;
    text-align: left;
    cursor: pointer;
    opacity: ${({ $hidden }) => ($hidden ? 0.6 : 1)};

    &:hover {
        background-color: ${({ $selected }) =>
            $selected ? 'var(--pl-accent)' : 'var(--pl-bg-hover)'};
    }
`;

const BoardOptionContent = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
`;

const BoardName = styled.span`
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const HiddenTag = styled.span`
    flex: none;
    font-size: 11px;
    opacity: 0.75;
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

const NoBoard = styled.button`
    flex: none;
    align-self: flex-start;
    margin-top: 12px;
    padding: 6px 12px;
    border-radius: 4px;
    border: 1px solid var(--pl-border);
    background-color: transparent;
    color: var(--pl-text-secondary);
    font-size: 13px;
    cursor: pointer;

    &:hover {
        background-color: var(--pl-bg-hover);
    }
`;

/**
 * The footer lives in the content instead of `AppModal`'s `footer` prop: the
 * two-step dialogs swap this body for the list body, and a footer owned by the
 * dialog would have to reach into it for the current list selection.
 */
const BoardPickerBodyInner = (props: BodyProps) => {
    const { t } = useI18n();
    const { tokens } = useThemeTokens();
    const colorOf = React.useMemo(
        () => createBoardMarkColorOf(props.boards, tokens, tokens.bgElevated),
        [props.boards, tokens]
    );
    const selectedColorOf = React.useMemo(
        () => createBoardMarkColorOf(props.boards, tokens, tokens.accent),
        [props.boards, tokens]
    );
    const [keyword, setKeyword] = React.useState('');
    // Default is creation time, newest first; the choice is intentionally not
    // persisted -- it is a per-dialog convenience, not a setting.
    const [sortBy, setSortBy] = React.useState<SortBy>('created');

    const boards = React.useMemo(() => {
        const term = keyword.trim().toLowerCase();
        const list = Object.values(props.boards).filter(
            (board) => term === '' || board.name.toLowerCase().includes(term)
        );

        return list.sort((a, b) => {
            switch (sortBy) {
                case 'name':
                    return a.name.localeCompare(b.name);
                case 'visited':
                    return (b.lastVisitTime ?? 0) - (a.lastVisitTime ?? 0);
                default:
                    return (b.createdTime ?? 0) - (a.createdTime ?? 0);
            }
        });
    }, [props.boards, keyword, sortBy]);

    return (
        <Body>
            <Toolbar>
                <Input
                    allowClear
                    autoFocus
                    placeholder={t('kanban.boardPicker.search')}
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                />
                <Select<SortBy>
                    value={sortBy}
                    style={{ width: 150, flex: 'none' }}
                    onChange={setSortBy}
                >
                    <Option value="created">{t('kanban.boardPicker.sortCreated')}</Option>
                    <Option value="visited">{t('kanban.boardPicker.sortVisited')}</Option>
                    <Option value="name">{t('kanban.boardPicker.sortName')}</Option>
                </Select>
            </Toolbar>
            {boards.length === 0 ? (
                <Empty>{t('kanban.boardPicker.empty')}</Empty>
            ) : (
                <Grid role="listbox" aria-label={t('kanban.boardPicker.title')}>
                    {boards.map((board) => {
                        const selected = board._id === props.value;
                        const mark = resolveBoardMark(
                            board,
                            selected ? selectedColorOf : colorOf,
                            selected ? tokens.accent : tokens.bgElevated
                        );
                        const optionStyle = mark.style === 'tint' ? {} : mark.surfaceStyle;
                        const optionTint =
                            !selected && mark.style === 'tint'
                                ? mark.visual.tintBackground
                                : undefined;
                        return (
                            <Hint key={board._id} kind="live" label={board.name}>
                                <BoardOption
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    $selected={selected}
                                    $hidden={!!board.hidden}
                                    $tint={optionTint}
                                    style={optionStyle}
                                    onClick={() => props.onPick(board._id)}
                                >
                                    <BoardOptionContent>
                                        {board.icon ? (
                                            <BoardMarkIcon
                                                icon={board.icon}
                                                color={mark.visual.iconColor}
                                                size={17}
                                            />
                                        ) : undefined}
                                        <BoardName>{board.name}</BoardName>
                                    </BoardOptionContent>
                                    {board.hidden ? (
                                        <HiddenTag>{t('kanban.boardPicker.hidden')}</HiddenTag>
                                    ) : undefined}
                                </BoardOption>
                            </Hint>
                        );
                    })}
                </Grid>
            )}
            {props.allowNone ? (
                <NoBoard type="button" onClick={() => props.onPick(undefined)}>
                    {props.noneLabel ?? t('kanban.boardPicker.none')}
                </NoBoard>
            ) : undefined}
            <PickerFooter>
                <Button onClick={props.onCancel}>{t('common.cancel')}</Button>
            </PickerFooter>
        </Body>
    );
};

/**
 * The grid on its own, so a dialog that only swaps its content can reuse it.
 * Mounted fresh on every open (`destroyOnHidden`), which is what resets the
 * search term and the sort order.
 */
export const BoardPickerBody = connect((state: RootState) => ({
    boards: state.kanban.boards,
}))(BoardPickerBodyInner);

const BoardPickerInner = (props: BoardPickerProps) => {
    const { t } = useI18n();

    return (
        <AppModal
            open={props.open}
            title={t('kanban.boardPicker.title')}
            onCancel={props.onClose}
            zIndex={props.zIndex ?? LAYER.picker}
            width={DAY_EDITOR_WIDTH}
            footer={null}
            afterOpenChange={(open) => {
                if (!open) {
                    props.onClosed?.();
                }
            }}
            /* Starting clean is the point: a stale search term from last time
               would hide most of the grid on open. */
            destroyOnHidden
        >
            <BoardPickerBody
                value={props.value}
                allowNone={props.allowNone}
                noneLabel={props.noneLabel}
                onPick={props.onPick}
                onCancel={props.onClose}
            />
        </AppModal>
    );
};

/**
 * Dialog-based board chooser. It is a dialog rather than a dropdown because
 * the list grows without bound, needs a search box, and has to carry the
 * "hidden" marker -- none of which fit in a `Select`.
 */
export const BoardPicker = BoardPickerInner;
