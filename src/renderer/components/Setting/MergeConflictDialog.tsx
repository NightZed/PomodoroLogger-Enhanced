import * as React from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import { AppModal } from '../AppModal';
import { FEEDBACK_MESSAGES } from '../feedback';
import { useI18n } from '../../i18n';
import { useThemeTokens } from '../../theme/useThemeTokens';
import { adaptBoardMarkColor } from '../../../components/Visualization/boardColors';
import {
    BOARD_COLOR_STYLE_LABEL_KEYS,
    boardMarkSurfaceStyle,
    getBoardIconOption,
    normalizeBoardColor,
    normalizeBoardColorStyle,
    resolveBoardMarkVisual,
} from '../Kanban/boardMarks';
import type { BoardColorStyle } from '../Kanban/type';
import type {
    MergeChoice,
    MergeChoices,
    MergeConflict,
    MergePreview,
} from '../../../shared/dataMerger/dataMerger';

export interface MergeConflictDialogProps {
    open: boolean;
    token?: string;
    preview?: MergePreview;
    onCancel: () => void;
    onConfirm: (choices: MergeChoices, token: string) => void | Promise<void>;
}

const Body = styled.div`
    max-height: 60vh;
    overflow-y: auto;
    padding-right: 4px;
    font-size: 13px;
`;

const Intro = styled.p`
    margin: 0 0 12px;
    color: var(--pl-text-secondary);
    line-height: 1.6;
`;

const Section = styled.section`
    margin-top: 16px;
`;

const SectionHead = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
`;

const SectionTitle = styled.h4`
    margin: 0;
    font-size: 13px;
    font-weight: 600;
`;

const Bulk = styled.div`
    display: flex;
    gap: 6px;
    flex-shrink: 0;
`;

const ConflictCard = styled.div`
    margin-bottom: 8px;
    padding: 8px 10px;
    border: 1px solid var(--pl-border);
    border-radius: 6px;
    background-color: var(--pl-bg-elevated);
`;

const ConflictTitle = styled.div`
    margin-bottom: 6px;
    font-weight: 500;
    word-break: break-word;
`;

const Options = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
`;

const OptionLabel = styled.label<{ $selected: boolean }>`
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    padding: 8px;
    border: 1px solid ${({ $selected }) => ($selected ? 'var(--pl-primary)' : 'var(--pl-border)')};
    border-radius: 6px;
    background-color: ${({ $selected }) => ($selected ? 'var(--pl-bg-hover)' : 'var(--pl-bg)')};
    line-height: 1.5;
    word-break: break-word;
    cursor: pointer;
`;

const OptionBody = styled.span`
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
`;

const OptionHeader = styled.span`
    font-size: 12px;
    font-weight: 600;
    color: var(--pl-text-secondary);
`;

const OptionValue = styled.span`
    white-space: pre-wrap;
`;

const ValueLine = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
`;

const IconPreview = styled.span`
    display: inline-flex;
    align-items: center;
    flex: none;
    font-size: 16px;
    color: var(--pl-text);
`;

const ColorSwatch = styled.span`
    display: inline-block;
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 3px;
    border: 1px solid var(--pl-border);
    box-sizing: border-box;
`;

const StylePreview = styled.span`
    display: inline-block;
    flex: none;
    width: 38px;
    height: 18px;
    border-radius: 3px;
    border: 1px solid var(--pl-border);
    box-sizing: border-box;
`;

const OptionalList = styled.div`
    display: grid;
    gap: 4px;
    margin-top: 6px;
`;

const OptionalLabel = styled.label`
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
`;

const Footer = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
`;

const Status = styled.span`
    margin-right: auto;
    color: var(--pl-text-secondary);
    font-size: 12px;
`;

const groupConflicts = (conflicts: MergeConflict[]) => {
    const order: MergeConflict['kind'][] = [
        'card-position',
        'card-field',
        'session-binding',
        'session-field',
        'session-board',
        'list-title',
        'list-order',
        'board-field',
    ];
    const map = new Map<MergeConflict['kind'], MergeConflict[]>();
    for (const conflict of conflicts) {
        const bucket = map.get(conflict.kind) ?? [];
        bucket.push(conflict);
        map.set(conflict.kind, bucket);
    }
    return order.filter((kind) => map.has(kind)).map((kind) => ({ kind, items: map.get(kind)! }));
};

export const MergeConflictDialog: React.FC<MergeConflictDialogProps> = ({
    open,
    token,
    preview,
    onCancel,
    onConfirm,
}) => {
    const copy = FEEDBACK_MESSAGES.setting.mergeDialog;
    const { t } = useI18n();
    const { tokens } = useThemeTokens();
    const conflicts = preview?.conflicts ?? [];
    const optional = preview?.optional ?? [];

    const [answers, setAnswers] = React.useState<{ [id: string]: MergeChoice }>({});
    const [optionalChecked, setOptionalChecked] = React.useState<{ [id: string]: boolean }>({});

    React.useEffect(() => {
        const nextAnswers: { [id: string]: MergeChoice } = {};
        for (const conflict of preview?.conflicts ?? []) {
            nextAnswers[conflict.id] = 'import';
        }
        setAnswers(nextAnswers);
        const next: { [id: string]: boolean } = {};
        for (const group of preview?.optional ?? []) {
            next[group.id] = true;
        }
        setOptionalChecked(next);
    }, [preview, token, open]);

    const setAnswer = (id: string, choice: MergeChoice) => {
        setAnswers((prev) => ({ ...prev, [id]: choice }));
    };

    const setAllInKind = (items: MergeConflict[], choice: MergeChoice) => {
        setAnswers((prev) => {
            const next = { ...prev };
            for (const item of items) {
                next[item.id] = choice;
            }
            return next;
        });
    };

    const setAllEverywhere = (choice: MergeChoice) => {
        const next: { [id: string]: MergeChoice } = {};
        for (const conflict of conflicts) {
            next[conflict.id] = choice;
        }
        setAnswers(next);
        const nextOptional: { [id: string]: boolean } = {};
        for (const group of optional) {
            nextOptional[group.id] = choice === 'import';
        }
        setOptionalChecked(nextOptional);
    };

    const unresolved = conflicts.filter((conflict) => answers[conflict.id] === undefined).length;

    const confirm = () => {
        if (!token || unresolved > 0) {
            return;
        }
        const choices: MergeChoices = { ...answers };
        for (const group of optional) {
            choices[group.id] = optionalChecked[group.id] === false ? 'local' : 'import';
        }
        void onConfirm(choices, token);
    };

    const fieldLabel = (conflict: MergeConflict) => {
        if (!conflict.field) {
            return '';
        }
        const labels = copy.fieldLabels as { [key: string]: string | undefined };
        return labels[conflict.field] ?? conflict.field;
    };

    const groupTitle = (kind: MergeConflict['kind']) =>
        (copy.groups as { [key: string]: string | undefined })[kind] ?? kind;

    const markFieldOf = (conflict: MergeConflict): 'icon' | 'color' | 'colorStyle' | undefined => {
        if (conflict.kind !== 'card-field' && conflict.kind !== 'board-field') {
            return undefined;
        }
        if (
            conflict.field === 'icon' ||
            conflict.field === 'color' ||
            conflict.field === 'colorStyle'
        ) {
            return conflict.field;
        }
        return undefined;
    };

    type MarkPreview =
        | {
              kind: 'icon';
              Icon: React.ComponentType<{ style?: React.CSSProperties; 'aria-label'?: string }>;
          }
        | { kind: 'color'; color: string }
        | { kind: 'style'; style: BoardColorStyle };

    const resolveMarkValue = (
        conflict: MergeConflict,
        value: string
    ): { text: string; preview?: MarkPreview } => {
        if (value === '') {
            return { text: copy.emptyValue };
        }
        const field = markFieldOf(conflict);
        if (field === 'icon') {
            const option = getBoardIconOption(value);
            if (!option) {
                return { text: value };
            }
            return { text: t(option.labelKey), preview: { kind: 'icon', Icon: option.Icon } };
        }
        if (field === 'color') {
            const color = normalizeBoardColor(value);
            return color ? { text: value, preview: { kind: 'color', color } } : { text: value };
        }
        if (field === 'colorStyle') {
            const style = normalizeBoardColorStyle(value);
            if (!style) {
                return { text: value };
            }
            return {
                text: t(BOARD_COLOR_STYLE_LABEL_KEYS[style]),
                preview: { kind: 'style', style },
            };
        }
        return { text: value };
    };

    const valueText = (conflict: MergeConflict, value: string): string =>
        resolveMarkValue(conflict, value).text;

    const optionName = (
        conflict: MergeConflict,
        label: string,
        sideLabel: string,
        value: string
    ): string => {
        const base = `${label}: ${sideLabel}`;
        return markFieldOf(conflict) === undefined
            ? base
            : `${base}: ${valueText(conflict, value)}`;
    };

    const renderValue = (conflict: MergeConflict, value: string) => {
        const { text, preview } = resolveMarkValue(conflict, value);
        if (!preview) {
            return text;
        }
        if (preview.kind === 'icon') {
            const Icon = preview.Icon;
            return (
                <ValueLine>
                    <IconPreview role="img" aria-hidden="true" title={text}>
                        <Icon />
                    </IconPreview>
                    <span>{text}</span>
                </ValueLine>
            );
        }
        if (preview.kind === 'color') {
            return (
                <ValueLine>
                    <ColorSwatch
                        role="img"
                        aria-hidden="true"
                        title={text}
                        style={{ backgroundColor: preview.color }}
                    />
                    <span>{text}</span>
                </ValueLine>
            );
        }
        const surface = tokens.bgElevated;
        const previewColor = adaptBoardMarkColor(tokens.primary, surface);
        const visual = resolveBoardMarkVisual(previewColor, preview.style, surface);
        return (
            <ValueLine>
                <StylePreview
                    role="img"
                    aria-hidden="true"
                    title={text}
                    style={{
                        backgroundColor: surface,
                        ...boardMarkSurfaceStyle(visual, preview.style),
                    }}
                />
                <span>{text}</span>
            </ValueLine>
        );
    };

    const titleOf = (conflict: MergeConflict) => {
        const base = `${conflict.label}${conflict.field ? ` · ${fieldLabel(conflict)}` : ''}`;
        if (!conflict.board) {
            return base;
        }
        const content = conflict.kind === 'board-field' ? fieldLabel(conflict) || base : base;
        return copy.withBoard(conflict.board, content);
    };

    return (
        <AppModal
            open={open}
            title={copy.title}
            width={900}
            onCancel={onCancel}
            footer={
                <Footer>
                    <Status role="status">
                        {conflicts.length === 0
                            ? copy.noConflicts
                            : unresolved > 0
                              ? copy.unresolved(unresolved)
                              : copy.resolved(conflicts.length)}
                    </Status>
                    <Button onClick={() => setAllEverywhere('local')}>{copy.allLocal}</Button>
                    <Button onClick={() => setAllEverywhere('import')}>{copy.allImport}</Button>
                    <Button onClick={onCancel}>{copy.cancel}</Button>
                    <Button type="primary" disabled={unresolved > 0 || !token} onClick={confirm}>
                        {copy.confirm}
                    </Button>
                </Footer>
            }
        >
            <Body>
                <Intro>{copy.intro}</Intro>
                {conflicts.length === 0 ? <div>{copy.noConflicts}</div> : undefined}
                {groupConflicts(conflicts).map(({ kind, items }) => {
                    const title = groupTitle(kind);
                    return (
                        <Section key={kind} aria-label={title}>
                            <SectionHead>
                                <SectionTitle>{title}</SectionTitle>
                                <Bulk>
                                    <Button
                                        size="small"
                                        aria-label={`${title} ${copy.allLocal}`}
                                        onClick={() => setAllInKind(items, 'local')}
                                    >
                                        {copy.allLocal}
                                    </Button>
                                    <Button
                                        size="small"
                                        aria-label={`${title} ${copy.allImport}`}
                                        onClick={() => setAllInKind(items, 'import')}
                                    >
                                        {copy.allImport}
                                    </Button>
                                </Bulk>
                            </SectionHead>
                            {items.map((conflict) => {
                                const name = `merge-conflict-${conflict.id}`;
                                const current = answers[conflict.id];
                                const label = titleOf(conflict);
                                return (
                                    <ConflictCard key={conflict.id} role="group" aria-label={label}>
                                        <ConflictTitle>{label}</ConflictTitle>
                                        <Options>
                                            <OptionLabel $selected={current === 'local'}>
                                                <input
                                                    type="radio"
                                                    name={name}
                                                    checked={current === 'local'}
                                                    aria-label={optionName(
                                                        conflict,
                                                        label,
                                                        copy.local,
                                                        conflict.local
                                                    )}
                                                    onChange={() => setAnswer(conflict.id, 'local')}
                                                />
                                                <OptionBody>
                                                    <OptionHeader>{copy.local}</OptionHeader>
                                                    <OptionValue>
                                                        {renderValue(conflict, conflict.local)}
                                                    </OptionValue>
                                                </OptionBody>
                                            </OptionLabel>
                                            <OptionLabel $selected={current === 'import'}>
                                                <input
                                                    type="radio"
                                                    name={name}
                                                    checked={current === 'import'}
                                                    aria-label={optionName(
                                                        conflict,
                                                        label,
                                                        copy.imported,
                                                        conflict.import
                                                    )}
                                                    onChange={() =>
                                                        setAnswer(conflict.id, 'import')
                                                    }
                                                />
                                                <OptionBody>
                                                    <OptionHeader>{copy.imported}</OptionHeader>
                                                    <OptionValue>
                                                        {renderValue(conflict, conflict.import)}
                                                    </OptionValue>
                                                </OptionBody>
                                            </OptionLabel>
                                        </Options>
                                    </ConflictCard>
                                );
                            })}
                        </Section>
                    );
                })}
                {optional.length > 0 ? (
                    <Section aria-label={copy.optionalTitle}>
                        <SectionTitle>{copy.optionalTitle}</SectionTitle>
                        <Intro>{copy.optionalHint}</Intro>
                        <OptionalList>
                            {optional.map((group) => (
                                <OptionalLabel key={group.id}>
                                    <input
                                        type="checkbox"
                                        checked={optionalChecked[group.id] !== false}
                                        onChange={(event) => {
                                            const checked = event.target.checked;
                                            setOptionalChecked((prev) => ({
                                                ...prev,
                                                [group.id]: checked,
                                            }));
                                        }}
                                    />
                                    <span>
                                        {(
                                            copy.optionalLabels as {
                                                [key: string]: (count: number) => string;
                                            }
                                        )[group.kind](group.count)}
                                    </span>
                                </OptionalLabel>
                            ))}
                        </OptionalList>
                    </Section>
                ) : undefined}
            </Body>
        </AppModal>
    );
};
