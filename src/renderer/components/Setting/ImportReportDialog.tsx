import * as React from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import { AppModal } from '../AppModal';
import { FEEDBACK_MESSAGES } from '../feedback';
import type { ImportSummary } from '../../../shared/dataTransfer/importSummary';

export interface ImportReportDialogProps {
    open: boolean;
    /** Omitted only before the first report arrives. */
    summary?: ImportSummary;
    /** Which operation produced the summary; only changes the title. */
    operation: 'import' | 'merge';
    onClose: () => void;
    onOpenLogDir: () => void;
    /** Closes the report and opens the data check, which can fix the rest. */
    onCheckData: () => void;
    /** Close without motion while handing over to the data-check dialog. */
    instant?: boolean;
}

const Group = styled.section`
    margin-top: 14px;
`;

const GroupTitle = styled.h4`
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
`;

const Item = styled.div`
    font-size: 13px;
    line-height: 1.7;
`;

const BoardList = styled.ul`
    margin: 0;
    padding-left: 22px;
    list-style: disc outside;
`;

const BoardItem = styled.li`
    font-size: 13px;
    line-height: 1.7;
`;

/** A subgroup of the check-and-repair tree, indented under its parent row. */
const SubGroup = styled.div`
    padding-left: 22px;
`;

const Hint = styled.p`
    margin: 10px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: var(--pl-text-secondary);
`;

const Footer = styled.div`
    display: flex;
    justify-content: flex-end;
    gap: 8px;
`;

/**
 * The full result of an import or merge, grouped by what the user can do
 * about it. Every row is always shown, including zeros: the dialog is the
 * record of what the operation produced. The ids, titles and times live in
 * `data.log`; the "check and repair" panel is where broken rows are handled.
 */
export const ImportReportDialog: React.FC<ImportReportDialogProps> = (props) => {
    const copy = FEEDBACK_MESSAGES.setting.importReport;
    const counts = props.summary?.counts;
    const cardsOutsideLists = counts === undefined ? 0 : counts.detachedCards + counts.orphanCards;
    const danglingRefs =
        counts === undefined
            ? 0
            : counts.danglingBoardLists + counts.danglingListCards + counts.danglingCardSessions;
    const invalidBoard =
        counts === undefined ? 0 : counts.invalidBoardFixable + counts.invalidBoardBlocked;

    return (
        <AppModal
            open={props.open}
            instant={props.instant}
            title={props.operation === 'merge' ? copy.titleMerge : copy.titleImport}
            width={560}
            onCancel={props.onClose}
            footer={
                <Footer>
                    <Button onClick={props.onOpenLogDir}>{copy.openLog}</Button>
                    <Button onClick={props.onCheckData}>{copy.checkData}</Button>
                    <Button type="primary" onClick={props.onClose}>
                        {copy.done}
                    </Button>
                </Footer>
            }
        >
            {counts !== undefined ? (
                <>
                    <Group>
                        <GroupTitle>{copy.needsChecking}</GroupTitle>
                        <Item>{copy.cardsOutsideLists(cardsOutsideLists)}</Item>
                        {cardsOutsideLists > 0 ? (
                            <SubGroup>
                                <Item>{copy.detachedCards(counts.detachedCards)}</Item>
                                <Item>{copy.orphanCards(counts.orphanCards)}</Item>
                            </SubGroup>
                        ) : undefined}
                        <Item>{copy.orphanLists(counts.orphanLists)}</Item>
                        <Item>{copy.deadMoves(counts.deadMoves)}</Item>
                        <Item>{copy.danglingRefs(danglingRefs)}</Item>
                        <Item>{copy.invalidBoard(invalidBoard)}</Item>
                        {invalidBoard > 0 ? (
                            <SubGroup>
                                <Item>{copy.invalidBoardFixable(counts.invalidBoardFixable)}</Item>
                                <Item>{copy.invalidBoardBlocked(counts.invalidBoardBlocked)}</Item>
                            </SubGroup>
                        ) : undefined}
                        <Item>{copy.appHoursMismatch(counts.appHoursMismatch)}</Item>
                    </Group>

                    <Group>
                        <GroupTitle>{copy.scattered}</GroupTitle>
                        <Item>{copy.boardless(counts.boardless)}</Item>
                        <Item>{copy.unassigned(counts.unassigned)}</Item>
                        {counts.unassigned > 0 ? (
                            <BoardList>
                                {(props.summary?.unassignedBoards ?? []).map((entry) => (
                                    <BoardItem key={entry.boardId}>
                                        {copy.unassignedBoard(entry.boardName, entry.count)}
                                    </BoardItem>
                                ))}
                            </BoardList>
                        ) : undefined}
                    </Group>

                    <Group>
                        <GroupTitle>{copy.other}</GroupTitle>
                        <Item>{copy.rehomedCards(counts.rehomed)}</Item>
                    </Group>
                </>
            ) : undefined}

            <Hint>{copy.logHint}</Hint>
        </AppModal>
    );
};
