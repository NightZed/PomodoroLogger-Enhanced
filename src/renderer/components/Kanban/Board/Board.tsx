import { DragDropContext, Droppable, DropResult } from '@hello-pangea/dnd';
import React, { FC } from 'react';
import { BoardActionTypes, defaultBoard } from './action';
import styled from 'styled-components';
import List from '../List';
import { Button } from 'antd';
import { AntdIcon as Icon } from '../../antdIcon';
import { useI18n } from '../../../i18n';
import { Hint } from '../../../../components/common/Hint/Hint';
import { thinScrollBar } from '../../../style/scrollbar';
import { isShallowEqualByKeys } from '../../../utils';
import { KanbanBoard } from '../type';
import { dragActivity } from '../dragActivity';

const Container = styled.div`
    height: 100%;
    width: 100%;
    overflow-x: auto;
    margin: 0;
    ${thinScrollBar}
`;

const ListContainer = styled.div`
    display: flex;
    flex-direction: row;
    align-content: space-around;
`;

const ListPlaceholder = styled.div`
    margin: 4px;
    max-height: 4em;
    min-width: 200px;
    border-radius: 8px;
    border: 1px dashed rgba(0, 0, 0, 0.2);
    position: relative;
    display: flex;
    justify-content: center;
    align-items: center;
`;

export interface InputProps {
    boardId: string;
    /**
     * Read-only preview of the board's focused list (the Timer sider). The
     * preview owns its display mode (`full`) and never inherits the board's
     * search filter or card view, nor writes the shared `visibleCards`.
     */
    preview?: boolean;
    showHeader?: boolean;
}

const usefulPropNames = Object.keys(defaultBoard).concat(['lists', 'cards', 'boardId']);
interface Props extends KanbanBoard, BoardActionTypes, InputProps {}
export const Board: FC<Props> = React.memo(
    (props: Props) => {
        const { t } = useI18n();
        // The last pointer position is only needed by cards that mount right
        // after a cross-list drop: those never received a pointerenter, so they
        // ask the document instead (see the effect in Card.tsx). A passive
        // listener writing two numbers is cheaper than tracking it per card.
        React.useEffect(() => {
            const onPointerMove = (event: PointerEvent) => {
                dragActivity.pointer = { x: event.clientX, y: event.clientY };
            };
            window.addEventListener('pointermove', onPointerMove, { passive: true });
            return () => window.removeEventListener('pointermove', onPointerMove);
        }, []);

        const onDragStart = () => {
            dragActivity.dragging = true;
        };
        const onDragEnd = (result: DropResult) => {
            dragActivity.dragging = false;
            dragActivity.lastDropAt = performance.now();
            handleDragEnd(result);
        };

        const handleDragEnd = ({ source, destination, type }: DropResult) => {
            // dropped outside the list
            if (!destination) {
                return;
            }
            if (type === 'COLUMN') {
                // Prevent update if nothing has changed
                if (source.index !== destination.index) {
                    props.moveList(source.droppableId, source.index, destination.index);
                }
                return;
            }
            // Move card
            if (
                source.index !== destination.index ||
                source.droppableId !== destination.droppableId
            ) {
                props.moveCard(
                    source.droppableId,
                    destination.droppableId,
                    source.index,
                    destination.index
                );
            }
        };

        const addList = async () => {
            await props.addList(props._id, 'TestList');
        };

        // `mapStateToProps` spreads `state.kanban.boards[props.boardId]`,
        // which becomes `undefined` as soon as the board is deleted (e.g. from
        // the board editor while the Timer page still shows this board in its
        // sider). Rendering the children with such props would feed
        // `undefined` list/card ids into `List` and crash the renderer, so
        // bail out until the parent stops rendering this (deleted) board.
        if (!props._id) {
            return null;
        }

        const { preview = false } = props;
        let lists;
        if (preview) {
            lists = (provided: any) => (
                <ListContainer ref={provided.innerRef} {...provided.droppableProps}>
                    <List
                        listId={props.focusedList}
                        index={0}
                        key={0}
                        boardId={props.boardId}
                        focused={true}
                        preview={true}
                    />
                    {provided.placeholder}
                </ListContainer>
            );
        } else {
            lists = (provided: any) => (
                <ListContainer ref={provided.innerRef}>
                    {props.lists.map((listId, index) => (
                        <List
                            listId={listId}
                            index={index}
                            key={listId}
                            boardId={props.boardId}
                            focused={listId === props.focusedList}
                            done={listId === props.doneList}
                        />
                    ))}
                    {provided.placeholder}
                    <ListPlaceholder>
                        <Hint label={t('kanban.page.addList')}>
                            <Button
                                onClick={addList}
                                icon={<Icon type={'plus'} />}
                                shape="circle"
                                aria-label={t('kanban.page.addList')}
                            />
                        </Hint>
                    </ListPlaceholder>
                </ListContainer>
            );
        }

        return (
            <Container>
                <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
                    <Droppable droppableId={props._id} type="COLUMN" direction="horizontal">
                        {lists}
                    </Droppable>
                </DragDropContext>
            </Container>
        );
    },
    (prevProps, nextProps) => {
        return isShallowEqualByKeys(prevProps, nextProps, usefulPropNames);
    }
);
