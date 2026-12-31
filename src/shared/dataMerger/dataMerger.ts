import { cloneDeep } from 'lodash';
import { KanbanBoardState } from '../../renderer/components/Kanban/Board/action';
import { CardsState } from '../../renderer/components/Kanban/Card/action';
import {
    Card,
    KanbanBoard,
    List,
    ListsState,
    MoveInfo,
} from '../../renderer/components/Kanban/type';
import { PomodoroRecord } from '../../renderer/monitor/type';
import { roundHours } from '../hours';

export interface SourceData {
    records: PomodoroRecord[];
    cards: CardsState;
    lists: ListsState;
    boards: KanbanBoardState;
    move: MoveInfo[];
}

export type MergeChoice = 'local' | 'import';
export type MergeChoices = { [conflictId: string]: MergeChoice };

export type MergeConflictKind =
    | 'card-position'
    | 'card-field'
    | 'session-binding'
    | 'session-field'
    | 'session-board'
    | 'list-title'
    | 'list-order'
    | 'board-field';

export interface MergeConflict {
    id: string;
    kind: MergeConflictKind;
    entityId: string;
    label: string;
    /** Board context shown next to the entity so same-named cards/lists are distinguishable. */
    board?: string;
    field?: string;
    local: string;
    import: string;
}

export type OptionalImportKind = 'boards' | 'lists' | 'cards' | 'records';

export interface OptionalImportGroup {
    id: string;
    kind: OptionalImportKind;
    count: number;
    defaultChoice: 'import';
}

export interface MergePreview {
    conflicts: MergeConflict[];
    optional: OptionalImportGroup[];
}

export interface MergeResult {
    merged: SourceData;
    rehomed: { cardId: string; listId: string }[];
}

const CARD_FIELDS = [
    'title',
    'content',
    'estimated',
    'labels',
    'createdTime',
    'completedTime',
    'icon',
    'color',
    'colorStyle',
] as const;

const BOARD_FIELDS = [
    'name',
    'description',
    'doneList',
    'focusedList',
    'cardView',
    'icon',
    'color',
    'colorStyle',
    'pin',
    'distractionList',
] as const;

const stableStringify = (value: unknown): string => {
    if (value === undefined) {
        return 'undefined';
    }
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value) ?? 'undefined';
    }
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    const record = value as { [key: string]: unknown };
    return `{${Object.keys(record)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
        .join(',')}}`;
};

const same = (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b)) {
        return true;
    }
    if (typeof a !== typeof b || a === null || b === null) {
        return false;
    }
    if (typeof a !== 'object') {
        return false;
    }
    return stableStringify(a) === stableStringify(b);
};

const displayValue = (value: unknown): string => {
    if (value === undefined) {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    return JSON.stringify(value);
};

const shortValue = (value: unknown, max = 140): string => {
    const text = displayValue(value);
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const cardFieldValue = (card: Card, field: (typeof CARD_FIELDS)[number]): unknown => {
    if (field === 'estimated') {
        return card.spentTimeInHour?.estimated;
    }
    return (card as any)[field];
};

const boardFieldValue = (board: KanbanBoard, field: (typeof BOARD_FIELDS)[number]): unknown => {
    return (board as any)[field];
};

const cardTitle = (cards: CardsState, id: string | null): string => {
    if (id === null) {
        return '';
    }
    const card = cards[id];
    return card ? card.title || card._id : id;
};

const listTitle = (data: SourceData, id: string | null): string => {
    if (id === null) {
        return '';
    }
    const list = data.lists[id];
    return list ? list.title || list._id : id;
};

const boardLabel = (data: SourceData, id: string | undefined): string => {
    if (!id) {
        return '';
    }
    const board = data.boards[id];
    return board ? board.name || board._id : id;
};

const joinBoardNames = (...names: Array<string | undefined>): string =>
    unique(
        names.filter((name): name is string => typeof name === 'string' && name.length > 0)
    ).join(' / ');

const boardIdsOf = (data: SourceData): string[] => Object.keys(data.boards ?? {}).sort();

const listBoardName = (data: SourceData, listId: string | null): string => {
    if (listId === null) {
        return '';
    }
    for (const boardId of boardIdsOf(data)) {
        const board = data.boards[boardId];
        if ((board.lists ?? []).includes(listId)) {
            return board.name || board._id;
        }
    }
    return '';
};

const cardBoardName = (
    data: SourceData,
    placement: Map<string, string | null>,
    cardId: string | null
): string => {
    if (cardId === null) {
        return '';
    }
    return listBoardName(data, placement.get(cardId) ?? null);
};

const sessionBoardName = (data: SourceData, record: PomodoroRecord): string =>
    boardLabel(data, record.boardId) || record.boardId || '';

/**
 * Stable list order for one side: boards ordered by id, then each board's own
 * list order, then orphan lists sorted by id. Never depends on object key
 * insertion order.
 */
const orderedListIds = (data: SourceData): string[] => {
    const seen = new Set<string>();
    const result: string[] = [];
    const push = (id: string) => {
        if (seen.has(id)) {
            return;
        }
        seen.add(id);
        result.push(id);
    };
    for (const boardId of boardIdsOf(data)) {
        for (const listId of data.boards[boardId].lists ?? []) {
            if (data.lists?.[listId]) {
                push(listId);
            }
        }
    }
    for (const listId of Object.keys(data.lists ?? {}).sort()) {
        push(listId);
    }
    return result;
};

const orderedCardIds = (data: SourceData): string[] => Object.keys(data.cards ?? {}).sort();

const placementOf = (data: SourceData): Map<string, string | null> => {
    const placement = new Map<string, string>();
    for (const listId of orderedListIds(data)) {
        const list = data.lists[listId];
        for (const cardId of list.cards ?? []) {
            if (!placement.has(cardId)) {
                placement.set(cardId, listId);
            }
        }
    }
    const result = new Map<string, string | null>();
    for (const cardId of orderedCardIds(data)) {
        result.set(cardId, placement.get(cardId) ?? null);
    }
    return result;
};

const bindingOf = (data: SourceData): Map<string, string | null> => {
    const owners = new Map<string, string>();
    for (const cardId of orderedCardIds(data)) {
        const card = data.cards[cardId];
        for (const sessionId of card.sessionIds ?? []) {
            if (!owners.has(sessionId)) {
                owners.set(sessionId, cardId);
            }
        }
    }
    const result = new Map<string, string | null>();
    for (const record of data.records ?? []) {
        result.set(record._id, owners.get(record._id) ?? null);
    }
    return result;
};

const recordKeys = (record: PomodoroRecord): string[] => Object.keys(record);

const sessionFieldNames = (local: PomodoroRecord, imported: PomodoroRecord): string[] => {
    const keys = new Set([...recordKeys(local), ...recordKeys(imported)]);
    keys.delete('_id');
    keys.delete('boardId');
    return [...keys].sort();
};

const differingSessionFields = (local: PomodoroRecord, imported: PomodoroRecord): string[] =>
    sessionFieldNames(local, imported).filter(
        (key) => !same((local as any)[key], (imported as any)[key])
    );

const describeSessionSide = (record: PomodoroRecord, differing: string[]): string =>
    differing
        .filter((key) => (record as any)[key] !== undefined)
        .map((key) => `${key}=${shortValue((record as any)[key])}`)
        .join(', ');

const describeListPlacement = (data: SourceData, listId: string | null): string => {
    if (listId === null) {
        return '';
    }
    const list = data.lists[listId];
    if (!list) {
        return listId;
    }
    for (const boardId of boardIdsOf(data)) {
        const board = data.boards[boardId];
        if ((board.lists ?? []).includes(listId)) {
            return `${board.name || board._id} / ${list.title || list._id}`;
        }
    }
    return list.title || list._id;
};

const unique = <T>(items: T[]): T[] => [...new Set(items)];

const listOrderDifference = (local: List, imported: List): boolean => {
    const common = new Set(
        unique(local.cards ?? []).filter((id) => (imported.cards ?? []).includes(id))
    );
    const localSeq = unique((local.cards ?? []).filter((id) => common.has(id)));
    const importSeq = unique((imported.cards ?? []).filter((id) => common.has(id)));
    if (localSeq.length !== importSeq.length) {
        return true;
    }
    return localSeq.some((id, index) => importSeq[index] !== id);
};

/**
 * Lists every user-facing difference between two datasets. The merger never
 * picks a winner for these; the renderer asks the user and sends the choices
 * back to `mergeWithChoices`.
 */
export function previewMerge(local: SourceData, imported: SourceData): MergePreview {
    const conflicts: MergeConflict[] = [];
    const localPlacement = placementOf(local);
    const importedPlacement = placementOf(imported);
    const localBinding = bindingOf(local);
    const importedBinding = bindingOf(imported);
    const importedRecordMap = new Map<string, PomodoroRecord>();
    for (const record of imported.records ?? []) {
        importedRecordMap.set(record._id, record);
    }
    const localRecordSet = new Set((local.records ?? []).map((record) => record._id));

    for (const cardId of orderedCardIds(local)) {
        if (!imported.cards?.[cardId]) {
            continue;
        }
        const left = local.cards[cardId];
        const right = imported.cards[cardId];
        const localList = localPlacement.get(cardId) ?? null;
        const importList = importedPlacement.get(cardId) ?? null;
        const boardName = joinBoardNames(
            cardBoardName(local, localPlacement, cardId),
            cardBoardName(imported, importedPlacement, cardId)
        );
        if (localList !== importList) {
            conflicts.push({
                id: `card-position:${cardId}`,
                kind: 'card-position',
                entityId: cardId,
                label: left.title || left._id,
                ...(boardName ? { board: boardName } : {}),
                local: describeListPlacement(local, localList),
                import: describeListPlacement(imported, importList),
            });
        }
        for (const field of CARD_FIELDS) {
            const leftValue = cardFieldValue(left, field);
            const rightValue = cardFieldValue(right, field);
            if (same(leftValue, rightValue)) {
                continue;
            }
            conflicts.push({
                id: `card-field:${cardId}:${field}`,
                kind: 'card-field',
                entityId: cardId,
                label: left.title || left._id,
                ...(boardName ? { board: boardName } : {}),
                field,
                local: displayValue(leftValue),
                import: displayValue(rightValue),
            });
        }
    }

    for (const record of local.records ?? []) {
        const other = importedRecordMap.get(record._id);
        if (!other) {
            continue;
        }
        const leftOwner = localBinding.get(record._id) ?? null;
        const rightOwner = importedBinding.get(record._id) ?? null;
        const bindingBoard = joinBoardNames(
            leftOwner !== null
                ? cardBoardName(local, localPlacement, leftOwner)
                : sessionBoardName(local, record),
            rightOwner !== null
                ? cardBoardName(imported, importedPlacement, rightOwner)
                : sessionBoardName(imported, other)
        );
        if (leftOwner !== rightOwner) {
            conflicts.push({
                id: `session-binding:${record._id}`,
                kind: 'session-binding',
                entityId: record._id,
                label: record._id,
                ...(bindingBoard ? { board: bindingBoard } : {}),
                local: cardTitle(local.cards, leftOwner),
                import: cardTitle(imported.cards, rightOwner),
            });
        }
        const differing = differingSessionFields(record, other);
        if (differing.length > 0) {
            const fieldBoard = joinBoardNames(
                sessionBoardName(local, record),
                sessionBoardName(imported, other)
            );
            conflicts.push({
                id: `session-field:${record._id}`,
                kind: 'session-field',
                entityId: record._id,
                label: record._id,
                ...(fieldBoard ? { board: fieldBoard } : {}),
                local: describeSessionSide(record, differing),
                import: describeSessionSide(other, differing),
            });
        }
        if (leftOwner === null && rightOwner === null && !same(record.boardId, other.boardId)) {
            const boardConflictName = joinBoardNames(
                sessionBoardName(local, record),
                sessionBoardName(imported, other)
            );
            conflicts.push({
                id: `session-board:${record._id}`,
                kind: 'session-board',
                entityId: record._id,
                label: record._id,
                ...(boardConflictName ? { board: boardConflictName } : {}),
                local: boardLabel(local, record.boardId) || record.boardId || '',
                import: boardLabel(imported, other.boardId) || other.boardId || '',
            });
        }
    }

    for (const listId of orderedListIds(local)) {
        const left = local.lists?.[listId];
        const right = imported.lists?.[listId];
        if (!left || !right) {
            continue;
        }
        const boardName = joinBoardNames(
            listBoardName(local, listId),
            listBoardName(imported, listId)
        );
        if (!same(left.title, right.title)) {
            conflicts.push({
                id: `list-title:${listId}`,
                kind: 'list-title',
                entityId: listId,
                label: left.title || listId,
                ...(boardName ? { board: boardName } : {}),
                local: left.title ?? '',
                import: right.title ?? '',
            });
        }
        if (listOrderDifference(left, right)) {
            const common = new Set(
                unique(left.cards ?? []).filter((id) => (right.cards ?? []).includes(id))
            );
            const orderText = (data: SourceData, list: List) =>
                unique((list.cards ?? []).filter((id) => common.has(id)))
                    .map((id) => cardTitle(data.cards, id))
                    .join(' → ');
            conflicts.push({
                id: `list-order:${listId}`,
                kind: 'list-order',
                entityId: listId,
                label: left.title || listId,
                ...(boardName ? { board: boardName } : {}),
                local: orderText(local, left),
                import: orderText(imported, right),
            });
        }
    }

    for (const boardId of boardIdsOf(local)) {
        const left = local.boards[boardId];
        const right = imported.boards?.[boardId];
        if (!right) {
            continue;
        }
        for (const field of BOARD_FIELDS) {
            const leftValue = boardFieldValue(left, field);
            const rightValue = boardFieldValue(right, field);
            if (same(leftValue, rightValue)) {
                continue;
            }
            const format = (value: unknown) => {
                if (
                    (field === 'doneList' || field === 'focusedList') &&
                    typeof value === 'string'
                ) {
                    return listTitle(local, value) || listTitle(imported, value) || value;
                }
                return displayValue(value);
            };
            conflicts.push({
                id: `board-field:${boardId}:${field}`,
                kind: 'board-field',
                entityId: boardId,
                label: left.name || boardId,
                board: left.name || boardId,
                field,
                local: format(leftValue),
                import: format(rightValue),
            });
        }
    }

    const optional: OptionalImportGroup[] = [];
    const optionalGroup = (kind: OptionalImportKind, count: number) => {
        if (count > 0) {
            optional.push({
                id: `optional:${kind}`,
                kind,
                count,
                defaultChoice: 'import',
            });
        }
    };
    optionalGroup(
        'boards',
        Object.keys(imported.boards ?? {}).filter((id) => !local.boards?.[id]).length
    );
    optionalGroup(
        'lists',
        Object.keys(imported.lists ?? {}).filter((id) => !local.lists?.[id]).length
    );
    optionalGroup(
        'cards',
        Object.keys(imported.cards ?? {}).filter((id) => !local.cards?.[id]).length
    );
    optionalGroup(
        'records',
        (imported.records ?? []).filter((record) => !localRecordSet.has(record._id)).length
    );

    return { conflicts, optional };
}

const orderedBoardIds = (local: SourceData, imported: SourceData): string[] =>
    unique([...boardIdsOf(local), ...boardIdsOf(imported)]).sort();

const orderedListIdsBoth = (local: SourceData, imported: SourceData): string[] =>
    unique([...orderedListIds(local), ...orderedListIds(imported)]);

const orderedCardIdsBoth = (local: SourceData, imported: SourceData): string[] =>
    unique([...orderedCardIds(local), ...orderedCardIds(imported)]);

const mergeMoves = (local: MoveInfo[], imported: MoveInfo[]): MoveInfo[] => {
    const seen = new Set<string>();
    const result: MoveInfo[] = [];
    for (const row of [...(local ?? []), ...(imported ?? [])]) {
        const key = `${row.cardId}|${row.fromListId}|${row.toListId}|${row.time}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        result.push(cloneDeep(row));
    }
    result.sort((a, b) => {
        if (a.time !== b.time) {
            return a.time - b.time;
        }
        const left = `${a.cardId}|${a.fromListId}|${a.toListId}`;
        const right = `${b.cardId}|${b.fromListId}|${b.toListId}`;
        return left < right ? -1 : left > right ? 1 : 0;
    });
    return result;
};

const applyOptionalChoice = (choices: MergeChoices, kind: OptionalImportKind): boolean =>
    choices[`optional:${kind}`] !== 'local';

/**
 * Builds the merged dataset from the user's choices.
 *
 * Missing decisions default to keeping the local value; the UI requires an
 * explicit answer for every conflict before it calls this.
 */
export function mergeWithChoices(
    local: SourceData,
    imported: SourceData,
    choices: MergeChoices = {}
): MergeResult {
    const pick = (id: string): MergeChoice => (choices[id] === 'import' ? 'import' : 'local');
    const localPlacement = placementOf(local);
    const importedPlacement = placementOf(imported);
    const localBinding = bindingOf(local);
    const importedBinding = bindingOf(imported);
    const localRecordMap: { [id: string]: PomodoroRecord } = {};
    for (const record of local.records ?? []) {
        localRecordMap[record._id] = record;
    }
    const importedRecordMap: { [id: string]: PomodoroRecord } = {};
    for (const record of imported.records ?? []) {
        importedRecordMap[record._id] = record;
    }

    const includeBoard = (id: string) =>
        local.boards?.[id] !== undefined ||
        (imported.boards?.[id] !== undefined && applyOptionalChoice(choices, 'boards'));
    const includeList = (id: string) =>
        local.lists?.[id] !== undefined ||
        (imported.lists?.[id] !== undefined && applyOptionalChoice(choices, 'lists'));
    const includeCard = (id: string) =>
        local.cards?.[id] !== undefined ||
        (imported.cards?.[id] !== undefined && applyOptionalChoice(choices, 'cards'));
    const includeRecord = (id: string) =>
        localRecordMap[id] !== undefined ||
        (importedRecordMap[id] !== undefined && applyOptionalChoice(choices, 'records'));

    const includedBoardIds = orderedBoardIds(local, imported).filter(includeBoard);
    const includedListIds = orderedListIdsBoth(local, imported).filter(includeList);
    const includedCardIds = orderedCardIdsBoth(local, imported).filter(includeCard);
    const includedCardSet = new Set(includedCardIds);
    const includedListSet = new Set(includedListIds);

    const recordIds = unique([
        ...(local.records ?? []).map((record) => record._id),
        ...(imported.records ?? []).map((record) => record._id),
    ]).filter(includeRecord);
    const includedRecordSet = new Set(recordIds);

    // 1. Final card placements.
    const finalPlacement = new Map<string, string | null>();
    for (const cardId of includedCardIds) {
        const inLocal = local.cards?.[cardId] !== undefined;
        const inImport = imported.cards?.[cardId] !== undefined;
        let placement: string | null;
        if (inLocal && inImport) {
            const conflictId = `card-position:${cardId}`;
            const side =
                (localPlacement.get(cardId) ?? null) === (importedPlacement.get(cardId) ?? null)
                    ? 'local'
                    : pick(conflictId);
            placement =
                side === 'import'
                    ? (importedPlacement.get(cardId) ?? null)
                    : (localPlacement.get(cardId) ?? null);
        } else if (inLocal) {
            placement = localPlacement.get(cardId) ?? null;
        } else {
            placement = importedPlacement.get(cardId) ?? null;
        }
        if (placement !== null && !includedListSet.has(placement)) {
            placement = null;
        }
        finalPlacement.set(cardId, placement);
    }

    // 2. Lists: chosen membership and order.
    const assignedByList = new Map<string, Set<string>>();
    for (const [cardId, listId] of finalPlacement) {
        if (listId === null) {
            continue;
        }
        if (!assignedByList.has(listId)) {
            assignedByList.set(listId, new Set());
        }
        assignedByList.get(listId)!.add(cardId);
    }

    const mergedLists: ListsState = {};
    const knownCardIds = new Set([
        ...Object.keys(local.cards ?? {}),
        ...Object.keys(imported.cards ?? {}),
    ]);
    for (const listId of includedListIds) {
        const left = local.lists?.[listId];
        const right = imported.lists?.[listId];
        const base = cloneDeep((left ?? right) as List);
        if (left && right) {
            const titleConflict = `list-title:${listId}`;
            base.title = same(left.title, right.title)
                ? left.title
                : pick(titleConflict) === 'import'
                  ? right.title
                  : left.title;
        } else if (!left && right) {
            base.title = right.title;
        } else if (left) {
            base.title = left.title;
        }

        const assigned = assignedByList.get(listId) ?? new Set<string>();
        let preferred: string[] | undefined;
        let secondary: string[] | undefined;
        if (left && right) {
            if (listOrderDifference(left, right)) {
                const side = pick(`list-order:${listId}`);
                preferred = side === 'import' ? right.cards : left.cards;
                secondary = side === 'import' ? left.cards : right.cards;
            } else {
                preferred = left.cards;
                secondary = right.cards;
            }
        } else if (left) {
            preferred = left.cards;
            secondary = [];
        } else {
            preferred = right?.cards ?? [];
            secondary = [];
        }

        const cards: string[] = [];
        const add = (id: string) => {
            if (cards.includes(id)) {
                return;
            }
            if (!knownCardIds.has(id)) {
                // Preserve dangling local/import list references untouched.
                cards.push(id);
                return;
            }
            if (assigned.has(id)) {
                cards.push(id);
            }
        };
        for (const id of unique([...(preferred ?? []), ...(secondary ?? [])])) {
            add(id);
        }
        for (const cardId of includedCardIds) {
            if (assigned.has(cardId)) {
                add(cardId);
            }
        }
        base.cards = cards;
        mergedLists[listId] = base;
    }

    // 3. Boards: fields, list unions, deterministic non-conflicting metadata.
    const mergedBoards: KanbanBoardState = {};
    for (const boardId of includedBoardIds) {
        const left = local.boards?.[boardId];
        const right = imported.boards?.[boardId];
        const base = cloneDeep((left ?? right) as KanbanBoard);
        if (left && right) {
            for (const field of BOARD_FIELDS) {
                const leftValue = boardFieldValue(left, field);
                const rightValue = boardFieldValue(right, field);
                if (same(leftValue, rightValue)) {
                    continue;
                }
                const value =
                    pick(`board-field:${boardId}:${field}`) === 'import' ? rightValue : leftValue;
                if (value === undefined) {
                    delete (base as any)[field];
                } else {
                    (base as any)[field] = cloneDeep(value);
                }
            }
            if (
                right.createdTime !== undefined &&
                (left.createdTime === undefined || right.createdTime < left.createdTime)
            ) {
                base.createdTime = right.createdTime;
            }
            const leftVisit = left.lastVisitTime;
            const rightVisit = right.lastVisitTime;
            if (leftVisit === undefined) {
                if (rightVisit !== undefined) {
                    base.lastVisitTime = rightVisit;
                }
            } else if (rightVisit !== undefined && rightVisit > leftVisit) {
                base.lastVisitTime = rightVisit;
            }
            // `hidden` is a local view preference; existing boards keep local.
            if (left.hidden === undefined) {
                delete (base as any).hidden;
            } else {
                base.hidden = left.hidden;
            }
            const keepListRef = (id: string) =>
                includedListSet.has(id) ||
                (local.lists?.[id] === undefined && imported.lists?.[id] === undefined);
            base.lists = unique([...(left.lists ?? []), ...(right.lists ?? [])]).filter(
                keepListRef
            );
        } else if (left) {
            base.lists = unique(left.lists ?? []).filter(
                (id) =>
                    includedListSet.has(id) ||
                    (local.lists?.[id] === undefined && imported.lists?.[id] === undefined)
            );
        } else if (right) {
            base.lists = unique(right.lists ?? []).filter(
                (id) =>
                    includedListSet.has(id) ||
                    (local.lists?.[id] === undefined && imported.lists?.[id] === undefined)
            );
        }
        mergedBoards[boardId] = base;
    }

    const boardOfList = new Map<string, string>();
    for (const boardId of includedBoardIds) {
        for (const listId of mergedBoards[boardId].lists ?? []) {
            if (includedListSet.has(listId) && !boardOfList.has(listId)) {
                boardOfList.set(listId, boardId);
            }
        }
    }

    // 4. Session records: field/board decisions and ownership.
    const mergedRecordMap: { [id: string]: PomodoroRecord } = {};
    const finalOwner = new Map<string, string | null>();
    for (const recordId of recordIds) {
        const left = localRecordMap[recordId];
        const right = importedRecordMap[recordId];
        let base: PomodoroRecord;
        if (left && right) {
            const differing = differingSessionFields(left, right);
            const side =
                differing.length > 0 && pick(`session-field:${recordId}`) === 'import'
                    ? 'import'
                    : 'local';
            base = cloneDeep(side === 'import' ? right : left);
        } else {
            base = cloneDeep((left ?? right) as PomodoroRecord);
        }

        const leftOwner = localBinding.get(recordId) ?? null;
        const rightOwner = importedBinding.get(recordId) ?? null;
        let bindingConflictSide: MergeChoice | undefined;
        let owner: string | null;
        if (left && right) {
            if (leftOwner !== rightOwner) {
                bindingConflictSide = pick(`session-binding:${recordId}`);
                owner = bindingConflictSide === 'import' ? rightOwner : leftOwner;
            } else {
                owner = leftOwner;
            }
        } else if (left) {
            owner = leftOwner;
        } else {
            owner = rightOwner;
        }
        if (owner !== null && !includedCardSet.has(owner)) {
            owner = null;
        }
        finalOwner.set(recordId, owner);

        const ownerPlacement = owner === null ? null : (finalPlacement.get(owner) ?? null);
        const ownerBoard = ownerPlacement === null ? undefined : boardOfList.get(ownerPlacement);
        if (ownerBoard !== undefined) {
            base.boardId = ownerBoard;
        } else if (left && right) {
            if (bindingConflictSide !== undefined) {
                if (owner === null) {
                    // The chosen side is "unbound": keep that side's board.
                    const chosen = bindingConflictSide === 'import' ? right : left;
                    if (chosen.boardId === undefined || chosen.boardId === '') {
                        delete base.boardId;
                    } else {
                        base.boardId = chosen.boardId;
                    }
                }
            } else if (leftOwner === null && rightOwner === null) {
                if (same(left.boardId, right.boardId)) {
                    if (left.boardId === undefined || left.boardId === '') {
                        delete base.boardId;
                    } else {
                        base.boardId = left.boardId;
                    }
                } else {
                    const side = pick(`session-board:${recordId}`);
                    const value = side === 'import' ? right.boardId : left.boardId;
                    if (value === undefined || value === '') {
                        delete base.boardId;
                    } else {
                        base.boardId = value;
                    }
                }
            } else if (left.boardId === undefined || left.boardId === '') {
                delete base.boardId;
            } else {
                base.boardId = left.boardId;
            }
        } else if (base.boardId === undefined || base.boardId === '') {
            delete base.boardId;
        }
        mergedRecordMap[recordId] = base;
    }

    // 5. Cards: field decisions, final session ownership and actual hours.
    const ownedByCard = new Map<string, string[]>();
    for (const recordId of recordIds) {
        const owner = finalOwner.get(recordId) ?? null;
        if (owner === null) {
            continue;
        }
        if (!ownedByCard.has(owner)) {
            ownedByCard.set(owner, []);
        }
        ownedByCard.get(owner)!.push(recordId);
    }

    const mergedCards: CardsState = {};
    for (const cardId of includedCardIds) {
        const left = local.cards?.[cardId];
        const right = imported.cards?.[cardId];
        const base = cloneDeep((left ?? right) as Card);
        if (left && right) {
            for (const field of CARD_FIELDS) {
                const leftValue = cardFieldValue(left, field);
                const rightValue = cardFieldValue(right, field);
                if (same(leftValue, rightValue)) {
                    continue;
                }
                const value =
                    pick(`card-field:${cardId}:${field}`) === 'import' ? rightValue : leftValue;
                if (field === 'estimated') {
                    base.spentTimeInHour = {
                        ...base.spentTimeInHour,
                        estimated: value as number,
                    };
                } else if (value === undefined) {
                    delete (base as any)[field];
                } else {
                    (base as any)[field] = cloneDeep(value);
                }
            }
        }
        const baseSessionOrder = unique([
            ...(left?.sessionIds ?? []),
            ...(right?.sessionIds ?? []),
        ]);
        const owned = ownedByCard.get(cardId) ?? [];
        const ownedSet = new Set(owned);
        const resultSessionIds: string[] = [];
        const pushSession = (id: string) => {
            if (!resultSessionIds.includes(id)) {
                resultSessionIds.push(id);
            }
        };
        for (const id of baseSessionOrder) {
            if (ownedSet.has(id)) {
                pushSession(id);
                continue;
            }
            const known = localRecordMap[id] !== undefined || importedRecordMap[id] !== undefined;
            if (!known) {
                // Keep dangling session references: import never cleans them.
                pushSession(id);
            } else if (!includedRecordSet.has(id) && localRecordMap[id] === undefined) {
                // An explicitly skipped imported-only session must not stay
                // referenced by a freshly added card.
                continue;
            }
        }
        for (const id of owned) {
            pushSession(id);
        }
        base.sessionIds = resultSessionIds;
        let actual = 0;
        for (const id of resultSessionIds) {
            const record = mergedRecordMap[id];
            if (record) {
                actual += record.spentTimeInHour ?? 0;
            }
        }
        base.spentTimeInHour = {
            estimated: base.spentTimeInHour?.estimated ?? 0,
            actual,
        };
        mergedCards[cardId] = base;
    }

    // 6. Derived board totals from the final sessions.
    const totals: { [boardId: string]: { hours: number; sessions: Set<string> } } = {};
    for (const boardId of includedBoardIds) {
        totals[boardId] = { hours: 0, sessions: new Set() };
    }
    for (const recordId of recordIds) {
        const record = mergedRecordMap[recordId];
        const boardId = record.boardId;
        if (boardId === undefined) {
            continue;
        }
        const total = totals[boardId];
        if (total === undefined) {
            continue;
        }
        total.hours += record.spentTimeInHour ?? 0;
        total.sessions.add(record._id);
    }
    for (const boardId of includedBoardIds) {
        const board = mergedBoards[boardId];
        board.spentHours = roundHours(totals[boardId].hours);
        board.relatedSessions = Array.from(totals[boardId].sessions);
    }

    const records = recordIds
        .map((id) => mergedRecordMap[id])
        .sort((a, b) => a.startTime - b.startTime);

    return {
        merged: {
            boards: mergedBoards,
            cards: mergedCards,
            lists: mergedLists,
            records,
            move: mergeMoves(local.move ?? [], imported.move ?? []),
        },
        rehomed: [],
    };
}

export function travelCards(boardId: string, data: SourceData, callback: (card: Card) => void) {
    const board = data.boards[boardId];
    for (const listId of board.lists) {
        const list = data.lists[listId];
        for (const cardId of list.cards) {
            const card = data.cards[cardId];
            callback(card);
        }
    }
}
