import React from 'react';
import styled from 'styled-components';

import { Markdown } from '../../../renderer/components/Kanban/style/Markdown';

interface PanelProps {
    tags?: string[];
    history?: string[];
    search: (str: string) => void;
}

const StyledPanel = styled(Markdown)`
    line-height: 1.5;
    max-width: 280px;
`;

const TagButton = styled.button`
    appearance: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    line-height: inherit;
    text-align: inherit;
    cursor: pointer;
`;

const Title = styled.p`
    user-select: none;
    color: var(--pl-text-secondary);
    font-size: 0.8rem;
`;

const Group = styled.div`
    padding: 4px;
    max-width: 280px;
    line-height: 1.8;

    display: flex;
    flex-wrap: wrap;
    gap: 4px 2px;

    .pl-tag {
        white-space: nowrap;
    }
`;

export const SearchPanel = ({ history: _history, tags, search }: PanelProps) => {
    const setSearch = (str: string) => () => search(str);
    return (
        <StyledPanel>
            {tags?.length ? (
                <>
                    <Title>#TAGS</Title>
                    <Group>
                        {tags.map((x) => (
                            <React.Fragment key={x}>
                                <TagButton
                                    type="button"
                                    className="pl-tag"
                                    data-pressable
                                    onClick={setSearch(x)}
                                >
                                    {x}
                                </TagButton>
                                <span />
                            </React.Fragment>
                        ))}
                    </Group>
                </>
            ) : null}
            {/* <Title>HISTORY</Title>
            <Group>
                {history.map((x) => (
                    <span className="pl-tag" key={x} onClick={setSearch(x)}>
                        {x}
                    </span>
                ))}
            </Group> */}
        </StyledPanel>
    );
};
