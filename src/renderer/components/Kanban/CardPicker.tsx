import * as React from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import { connect } from 'react-redux';
import { AppModal } from '../AppModal';
import { useI18n } from '../../i18n';
import { DAY_EDITOR_WIDTH, DIALOG_BODY_MAX_HEIGHT } from '../dialogLayout';
import type { RootState } from '../../reducers';
import { LAYER } from '../layers';
import { Hint } from '../../../components/common/Hint/Hint';
import { useCardTheme } from './Card/labelPaletteContext';
import { BoardMarkIcon } from './boardMarks';
import { resolveCardMark } from './cardMark';

export interface CardPickerProps {
    open: boolean;
    /** The board whose cards are offered. Without one there is nothing to pick. */
    boardId?: string;
    value?: string;
    /** `undefined` means "no card": the session stays unattributed. */
    onPick: (cardId?: string) => void;
    onClose: () => void;
    /**
     * The Timer's ending mask is a full-viewport fixed layer at
     * `LAYER.sessionMask`; a dialog opened from it has to sit above that, or it
     * renders behind it. See `LAYER` for the full order.
     */
    zIndex?: number;
}

interface Props extends CardPickerProps {
    boards: RootState['kanban']['boards'];
    lists: RootState['kanban']['lists'];
    cards: RootState['kanban']['cards'];
}

/**
 * Same frame as the other pickers and the editor they open over: a fixed
 * height from `DIALOG_BODY_HEIGHT`, columns on `flex: 1`, buttons inside.
 *
 * The only axis that may scroll on the frame is horizontal (many lists). Each
 * column owns its own vertical scrollbar: the frame itself must never scroll,
 * or the dialog shows a second scrollbar on the right that looks like the whole
 * panel is too short.
 */
const Body = styled.div`
    display: flex;
    flex-direction: column;
    height: ${DIALOG_BODY_MAX_HEIGHT};
`;

const Columns = styled.div`
    display: flex;
    align-items: stretch;
    gap: 12px;
    flex: 1;
    min-height: 0;
    overflow-x: auto;
    overflow-y: hidden;
`;

const Column = styled.div`
    display: flex;
    flex-direction: column;
    flex: 1 0 150px;
    min-width: 150px;
    min-height: 0;
    overflow: hidden;
`;

const ColumnTitle = styled.div`
    flex: none;
    padding: 6px 0;
    margin-bottom: 2px;
    font-size: 12px;
    font-weight: 600;
    color: var(--pl-text-secondary);
    border-bottom: 1px solid var(--pl-border);
`;

const ColumnBody = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-right: 4px;
`;

const CardOption = styled.button<{ $selected: boolean; $tint?: string }>`
    display: block;
    flex: none;
    width: 100%;
    padding: 6px 8px;
    border-radius: 4px;
    border: 1px solid ${({ $selected }) => ($selected ? 'transparent' : 'var(--pl-border)')};
    background-color: ${({ $selected, $tint }) =>
        $selected ? 'var(--pl-accent)' : ($tint ?? 'var(--pl-bg-elevated)')};
    color: ${({ $selected }) => ($selected ? 'var(--pl-on-accent)' : 'var(--pl-text)')};
    font-size: 13px;
    line-height: 1.4;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    &:hover {
        background-color: ${({ $selected }) =>
            $selected ? 'var(--pl-accent)' : 'var(--pl-bg-hover)'};
    }
`;

const CardOptionContent = styled.span`
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
`;

const CardOptionName = styled.span`
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

const EmptyBody = styled.div`
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    color: var(--pl-text-secondary);
`;

const FooterRow = styled.div`
    display: flex;
    flex: none;
    justify-content: space-between;
    gap: 8px;
    margin-top: 12px;
`;

const CardPickerInner = (props: Props) => {
    const { t } = useI18n();
    const { surface, accent } = useCardTheme();
    const board = props.boardId === undefined ? undefined : props.boards[props.boardId];

    // The picker mirrors the board: one column per list, in board order. A list
    // whose cards are all gone is dropped so the dialog does not open full of
    // empty columns.
    const columns = React.useMemo(() => {
        if (board === undefined) {
            return [];
        }

        return (board?.lists ?? [])
            .map((listId) => props.lists[listId])
            .filter((list) => list !== undefined)
            .map((list) => ({
                list,
                cards: list.cards
                    .map((cardId) => props.cards[cardId])
                    .filter((card) => card !== undefined),
            }))
            .filter((column) => column.cards.length > 0);
    }, [board, props.lists, props.cards]);

    const isEmpty = columns.length === 0;

    return (
        <AppModal
            open={props.open}
            title={t('kanban.cardPicker.title', board?.name ?? '')}
            onCancel={props.onClose}
            zIndex={props.zIndex ?? LAYER.picker}
            /* Same frame as the board picker: the two are one click apart in
               the History day editor. */
            width={DAY_EDITOR_WIDTH}
            footer={null}
        >
            <Body>
                {isEmpty ? (
                    <EmptyBody>{t('kanban.cardPicker.empty')}</EmptyBody>
                ) : (
                    <Columns>
                        {columns.map((column) => (
                            <Column key={column.list._id}>
                                <ColumnTitle>{column.list.title}</ColumnTitle>
                                <ColumnBody role="listbox" aria-label={column.list.title}>
                                    {column.cards.map((card) => {
                                        const selected = card._id === props.value;
                                        const mark = resolveCardMark(
                                            card,
                                            selected ? accent : surface
                                        );
                                        const optionStyle =
                                            selected || mark.style === 'tint'
                                                ? {}
                                                : mark.surfaceStyle;
                                        const optionTint =
                                            !selected && mark.style === 'tint'
                                                ? mark.visual.tintBackground
                                                : undefined;
                                        return (
                                            <Hint key={card._id} kind="live" label={card.title}>
                                                <CardOption
                                                    type="button"
                                                    role="option"
                                                    aria-selected={selected}
                                                    $selected={selected}
                                                    $tint={optionTint}
                                                    style={optionStyle}
                                                    onClick={() => props.onPick(card._id)}
                                                >
                                                    <CardOptionContent>
                                                        {card.icon ? (
                                                            <BoardMarkIcon
                                                                icon={card.icon}
                                                                color={mark.visual.iconColor}
                                                                size={15}
                                                            />
                                                        ) : undefined}
                                                        <CardOptionName>
                                                            {card.title ||
                                                                t('kanban.cardPicker.untitled')}
                                                        </CardOptionName>
                                                    </CardOptionContent>
                                                </CardOption>
                                            </Hint>
                                        );
                                    })}
                                </ColumnBody>
                            </Column>
                        ))}
                    </Columns>
                )}
                <FooterRow>
                    <Button onClick={() => props.onPick(undefined)}>
                        {t('kanban.cardPicker.noCard')}
                    </Button>
                    <Button onClick={props.onClose}>{t('kanban.cardPicker.cancel')}</Button>
                </FooterRow>
            </Body>
        </AppModal>
    );
};

/**
 * Shared card chooser: the Timer's ending mask uses it to decide which card a
 * finished focus session belongs to, and the History session editor reuses it
 * to (re)assign one after the fact. It is a dialog rather than a dropdown
 * because a board can hold many lists and the columns have to stay readable.
 */
export const CardPicker = connect((state: RootState) => ({
    boards: state.kanban.boards,
    lists: state.kanban.lists,
    cards: state.kanban.cards,
}))(CardPickerInner);
