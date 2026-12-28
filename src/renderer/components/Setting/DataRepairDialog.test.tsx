import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import { thunk } from 'redux-thunk';
import { DataRepairDialog } from './DataRepairDialog';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { dialogTitled } from '../SessionEditor/SessionEditor.testSupport';
import type {
    BlockedInvalidBoardSession,
    DataIssuesReport,
    FixableInvalidBoardSession,
} from '../../../shared/dataRepair';

const report: DataIssuesReport = {
    detachedCards: [
        {
            _id: 'c1',
            title: '调研',
            spentHours: 1.5,
            sessionCount: 2,
            listTitle: '待办',
            listId: 'l1',
        },
    ],
    orphanCards: [{ _id: 'c2', title: '旧草稿', spentHours: 0, sessionCount: 0 }],
    lists: [{ _id: 'l1', title: '待办' }],
    moves: { total: 3, cardCount: 1 },
    dangling: [
        {
            kind: 'listCards',
            ownerId: 'l2',
            ownerTitle: '进行中',
            count: 1,
            ids: [{ id: 'goneCard', times: 1 }],
        },
        {
            kind: 'cardSessions',
            ownerId: 'c1',
            ownerTitle: '调研',
            count: 1,
            ids: [{ id: 'goneSession', times: 1 }],
        },
    ],
    appHours: { over: 0, under: 0 },
};

const repairData = jest.fn();
const moveCardToBoard = jest.fn();
const applyRepair = jest.fn();
const onRescan = jest.fn();
const onClose = jest.fn();

/** The restore picker is a connected subtree; give it a board to offer. */
const boards = {
    b1: {
        _id: 'b1',
        name: 'Alpha',
        description: '',
        lists: ['l1'],
        focusedList: 'l1',
        doneList: 'l1',
        relatedSessions: [],
        spentHours: 0,
    },
};
const store = createStore(
    (value: any) => value,
    {
        kanban: { boards, lists: { l1: { _id: 'l1', title: 'Todo', cards: [] } }, cards: {} },
    } as any,
    applyMiddleware(thunk) as any
);

/** The dialog with the providers the app gives it: real feedback and store. */
const Harness = ({ report: value, ...overrides }: any) => (
    <AntdApp>
        <FeedbackContextBridge />
        <Provider store={store}>
            <DataRepairDialog
                open
                report={value}
                onClose={onClose}
                onRescan={onRescan}
                applyRepair={applyRepair}
                {...overrides}
            />
        </Provider>
    </AntdApp>
);

const renderDialog = (value: DataIssuesReport = report, overrides: any = {}) =>
    render(<Harness report={value} {...overrides} />);

const applyButton = () => screen.getByRole('button', { name: 'Apply' });

/** Answers the real confirmation dialog, so the transaction actually fires. */
const acceptConfirm = async () => {
    fireEvent.click(
        within(dialogTitled('Apply these fixes?')).getByRole('button', { name: 'Apply' })
    );
    await act(async () => {
        await Promise.resolve();
    });
};

/** The open confirmation dialog, read the way the user reads it. */
const confirmText = () => dialogTitled('Apply these fixes?').textContent ?? '';

const originalApi = (window as any).api;

beforeEach(() => {
    repairData.mockReset();
    moveCardToBoard.mockReset();
    moveCardToBoard.mockResolvedValue({ updatedCards: {}, updatedLists: {}, updatedBoards: {} });
    applyRepair.mockClear();
    onRescan.mockClear();
    onClose.mockClear();
    repairData.mockResolvedValue({
        removedCards: ['c1'],
        removedLists: ['l1'],
        updatedCards: {},
        updatedLists: {},
        updatedBoards: {},
        removedMoves: 3,
        repairedRefs: 2,
    });
    (window as any).api = { ...originalApi, repairData, moveCardToBoard };
});

afterEach(() => {
    (window as any).api = originalApi;
    cleanup();
});

describe('DataRepairDialog', () => {
    it('starts with the old-deletion residue checked and accident cards unchecked', () => {
        renderDialog();

        // Cards from a dead list, the list itself, moves and both dangling kinds
        // are selected; the card no list names is left alone.
        expect(screen.getByText('5 selected')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Restore selected (1)' })).toBeTruthy();
    });

    it('points at the app-hours calibration when only that is wrong', () => {
        const onOpenAppHours = jest.fn();
        const onlyHours: DataIssuesReport = {
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 12, under: 3 },
        };

        renderDialog(onlyHours, { onOpenAppHours });

        expect(screen.getByText('App hours mismatch (15)')).toBeTruthy();
        expect(screen.getByText(/15 pomodoros have app hours/)).toBeTruthy();
        expect(screen.queryByText('Nothing to fix')).toBeNull();
        expect(screen.queryByText(/Pick what to fix/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Calibrate app hours' }));
        expect(onOpenAppHours).toHaveBeenCalledTimes(1);
    });

    it('keeps the Cards heading and restore action when only orphan cards need attention', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [{ _id: 'c2', title: '旧草稿', spentHours: 0, sessionCount: 0 }],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('Cards (1)')).toBeTruthy();
        expect(screen.getByText('From deleted boards / lists (0)')).toBeTruthy();
        expect(screen.getByText('Not in any list (1)')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Restore selected (0)' })).toBeTruthy();
        expect(screen.getAllByRole('checkbox', { name: 'Select all' })).toHaveLength(1);
        expect(screen.queryByText('Nothing to fix')).toBeNull();
        // No list names the card, so there is no list line with a list id.
        expect(screen.queryByText(/\(list id:/)).toBeNull();
    });

    it('lists empty groups as titles only while other groups need attention', () => {
        renderDialog({
            detachedCards: [
                {
                    _id: 'c1',
                    title: 'Card',
                    spentHours: 0,
                    sessionCount: 0,
                    listTitle: 'Old',
                    listId: 'l-old',
                },
            ],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('App hours mismatch (0)')).toBeTruthy();
        expect(screen.getByText('Not in any list (0)')).toBeTruthy();
        expect(screen.getByText('Lists (0)')).toBeTruthy();
        expect(screen.getByText('Move records (0)')).toBeTruthy();
        expect(screen.getByText('Dangling references (0)')).toBeTruthy();
        expect(screen.queryByText('Nothing to fix')).toBeNull();
        expect(screen.getByText(/Pick what to fix/)).toBeTruthy();
        // Zero groups keep only their title: no explanation and no action.
        expect(screen.queryByText(/The board they belonged to is gone/)).toBeNull();
        expect(screen.queryByText(/have app hours that do not add up/)).toBeNull();
        expect(screen.queryByText(/They involve/)).toBeNull();
        expect(screen.queryByText(/Repairing removes only/)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Calibrate app hours' })).toBeNull();
        expect(screen.getAllByRole('checkbox', { name: 'Select all' })).toHaveLength(1);
    });

    it('shows the counts before touching anything', async () => {
        renderDialog();

        fireEvent.click(applyButton());

        // Nothing has been written yet.
        expect(repairData).not.toHaveBeenCalled();
        expect(applyRepair).not.toHaveBeenCalled();

        const text = confirmText();
        expect(text).toContain('1 card');
        expect(text).toContain('1 list');
        expect(text).toContain('3 move records');
        expect(text).toContain('2 references');
        expect(text).toContain('Deleting cannot be undone');
    });

    it('sends the whole selection once confirmed', async () => {
        renderDialog();

        fireEvent.click(applyButton());
        await acceptConfirm();

        expect(repairData).toHaveBeenCalledWith({
            cardIds: ['c1'],
            listIds: ['l1'],
            removeOrphanMoves: true,
            listCardRefIds: ['l2'],
            boardListRefIds: [],
            cardSessionRefIds: ['c1'],
            boardSessionIds: [],
        });
        expect(applyRepair).toHaveBeenCalledWith(expect.objectContaining({ removedCards: ['c1'] }));
        expect(onRescan).toHaveBeenCalledTimes(1);
        expect(
            await screen.findByText(
                'Removed 1 card and 1 list, dropped 3 move records, repaired 2 references'
            )
        ).toBeTruthy();
    });

    it('keeps the apply button unchanged and shows a disabled progress label only on the confirmation while a repair runs', async () => {
        let resolveRepair: (value: any) => void = () => {};
        repairData.mockReturnValue(
            new Promise((resolve) => {
                resolveRepair = resolve;
            })
        );
        renderDialog();

        fireEvent.click(applyButton());
        const confirmation = dialogTitled('Apply these fixes?');
        await act(async () => {
            fireEvent.click(within(confirmation).getByRole('button', { name: 'Apply' }));
        });

        const mainDialog = dialogTitled('Check & Repair Data');
        const mainApply = within(mainDialog).getByRole('button', { name: 'Apply' });
        expect(within(mainDialog).queryByRole('button', { name: 'Applying…' })).toBeNull();
        expect((mainApply as HTMLButtonElement).disabled).toBe(false);
        const confirmApply = within(confirmation).getByRole('button', {
            name: 'Applying…',
        }) as HTMLButtonElement;
        expect(confirmApply.disabled).toBe(true);
        const cancel = within(confirmation).getByRole('button', {
            name: 'Cancel',
        }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);

        await act(async () => {
            resolveRepair({
                removedCards: ['c1'],
                removedLists: ['l1'],
                updatedCards: {},
                updatedLists: {},
                updatedBoards: {},
                removedMoves: 3,
                repairedRefs: 2,
            });
        });

        await waitFor(() =>
            expect(screen.queryByRole('dialog', { name: 'Apply these fixes?' })).toBeNull()
        );
        const restored = within(dialogTitled('Check & Repair Data')).getByRole('button', {
            name: 'Apply',
        }) as HTMLButtonElement;
        expect(restored.disabled).toBe(false);
    });

    it('closes the confirmation and restores Apply when the repair fails', async () => {
        repairData.mockRejectedValue(new Error('disk full'));
        renderDialog();

        fireEvent.click(applyButton());
        const confirmation = dialogTitled('Apply these fixes?');
        await act(async () => {
            fireEvent.click(within(confirmation).getByRole('button', { name: 'Apply' }));
        });

        await waitFor(() =>
            expect(screen.queryByRole('dialog', { name: 'Apply these fixes?' })).toBeNull()
        );
        expect((await screen.findAllByText('Could Not Repair Data')).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/disk full/).length).toBeGreaterThan(0);
        const restored = within(dialogTitled('Check & Repair Data')).getByRole('button', {
            name: 'Apply',
        }) as HTMLButtonElement;
        expect(restored.disabled).toBe(false);
        expect(onRescan).not.toHaveBeenCalled();
    });

    it('confirms even when the selection only repairs references', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [
                {
                    kind: 'listCards',
                    ownerId: 'l2',
                    ownerTitle: '进行中',
                    count: 1,
                    ids: [{ id: 'goneCard', times: 1 }],
                },
            ],
        });

        fireEvent.click(applyButton());

        expect(repairData).not.toHaveBeenCalled();
        expect(confirmText()).toContain('1 reference');
    });

    it('lists the dead ids under a row and folds them after five', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [
                {
                    kind: 'cardSessions',
                    ownerId: 'c1',
                    ownerTitle: '调研',
                    count: 7,
                    ids: Array.from({ length: 7 }, (_, index) => ({
                        id: `dead-${index}`,
                        times: 1,
                    })),
                },
            ],
        });

        // The owner row keeps the owner title, its id and the count together;
        // the id is the only stable handle because the title can be edited.
        expect(
            screen.getByText('调研 · (card id: c1) · 7 invalid pomodoro references')
        ).toBeTruthy();
        expect(screen.getByText('(pomodoro id: dead-0)')).toBeTruthy();
        expect(screen.getByText('(pomodoro id: dead-4)')).toBeTruthy();
        expect(screen.queryByText('(pomodoro id: dead-5)')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Show more/ }));

        expect(screen.getByText('(pomodoro id: dead-6)')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
    });

    it('notes how often a repeated id is named', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [
                {
                    kind: 'cardSessions',
                    ownerId: 'c1',
                    ownerTitle: '调研',
                    count: 3,
                    ids: [{ id: 'goneSession', times: 3 }],
                },
            ],
        });

        expect(screen.getByText('(pomodoro id: goneSession) ×3')).toBeTruthy();
    });

    it('restores a single card from its row without deleting anything', async () => {
        renderDialog();

        // The first row's button is the detached card's; the orphan card's is
        // the second one.
        const restoreButtons = screen.getAllByRole('button', { name: 'Restore' });
        fireEvent.click(restoreButtons[0]);

        // The real picker opens, and answering it moves exactly that card.
        fireEvent.click(screen.getByRole('option', { name: 'Alpha' }));
        const picker = dialogTitled('Move to · Alpha');
        fireEvent.click(within(picker).getByRole('button', { name: 'Restore' }));

        await waitFor(() =>
            expect(moveCardToBoard).toHaveBeenCalledWith({ cardId: 'c1', targetListId: 'l1' })
        );
        expect(repairData).not.toHaveBeenCalled();
    });

    it('disables applying when nothing is selected', () => {
        renderDialog();

        // Clear every group whose select-all is on (the orphan group starts
        // unchecked, so its box is skipped).
        for (const box of screen.getAllByRole('checkbox', { name: 'Select all' })) {
            if ((box as HTMLInputElement).checked) {
                fireEvent.click(box);
            }
        }

        expect(screen.getByText('0 selected')).toBeTruthy();
        expect((applyButton() as HTMLButtonElement).disabled).toBe(true);
    });

    it('folds a long group and expands it on demand', () => {
        const orphans = Array.from({ length: 60 }, (_, index) => ({
            _id: `c${index}`,
            title: `card-${index}`,
            spentHours: 0,
            sessionCount: 0,
        }));
        renderDialog({
            detachedCards: [],
            orphanCards: orphans,
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
        });

        const cardBoxes = () => screen.getAllByRole('checkbox', { name: /^card-/ });
        const shown = cardBoxes().length;
        // Folded, not lost: the group is shorter than the data until expanded.
        expect(shown).toBeGreaterThan(0);
        expect(shown).toBeLessThan(orphans.length);

        fireEvent.click(
            screen.getByRole('button', {
                name: new RegExp(`Show all \\(${orphans.length - shown} more\\)`),
            })
        );
        expect(cardBoxes()).toHaveLength(orphans.length);
    });

    it('says what the dangling repair does and does not delete', () => {
        renderDialog();

        expect(screen.getByText(/Repairing removes only the references/i)).toBeTruthy();
        expect(screen.getByText('进行中 · (list id: l2) · 1 invalid card reference')).toBeTruthy();
    });

    // Regression: a rescan re-applied the default selection, so a row the user
    // had deliberately unchecked became checked again -- and the next Apply
    // deleted it.
    it('keeps an unchecked row unchecked across a rescan', () => {
        const { rerender } = renderDialog();

        fireEvent.click(screen.getByRole('checkbox', { name: '调研' }));
        expect(screen.getByText('4 selected')).toBeTruthy();

        // The list and both dangling rows are gone; the card is still there and
        // must stay unchecked -- re-applying the defaults would silently mark
        // it for deletion again.
        const next: DataIssuesReport = {
            ...report,
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
        };
        rerender(<Harness report={next} />);

        const cardBox = screen.getByRole('checkbox', { name: '调研' }) as HTMLInputElement;
        expect(cardBox.checked).toBe(false);
        expect(screen.getByText('0 selected')).toBeTruthy();
    });

    it('shows the summary and every checked group when the rescan finds nothing', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('Nothing to fix')).toBeTruthy();
        for (const title of [
            'App hours mismatch (0)',
            'Cards (0)',
            'From deleted boards / lists (0)',
            'Not in any list (0)',
            'Lists (0)',
            'Move records (0)',
            'Dangling references (0)',
            'Pomodoros with an invalid board (0)',
        ]) {
            expect(screen.getByText(title)).toBeTruthy();
        }
        expect(screen.queryByText(/Pick what to fix/)).toBeNull();
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.queryByRole('button', { name: /Restore selected/ })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Calibrate app hours' })).toBeNull();
    });

    // The scan cannot be cancelled from the page, so closing the dialog while
    // it runs would silently lose the result and force a second scan.
    it('cannot be closed while the scan is running, but closes once it finishes', () => {
        const view = renderDialog(report, { loading: true });
        const dialog = screen.getByRole('dialog', { name: 'Check & Repair Data' });

        // No X, blocked Esc and mask, disabled Cancel.
        expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();
        fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
        const wrap = dialog.parentElement as HTMLElement;
        fireEvent.mouseDown(wrap);
        fireEvent.click(wrap);
        const cancel = within(dialog).getByRole('button', {
            name: 'Cancel',
        }) as HTMLButtonElement;
        expect(cancel.disabled).toBe(true);
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(cancel);
        expect(onClose).not.toHaveBeenCalled();

        view.rerender(<Harness report={report} loading={false} />);
        const openDialog = screen.getByRole('dialog', { name: 'Check & Repair Data' });
        const openWrap = openDialog.parentElement as HTMLElement;
        fireEvent.mouseDown(openWrap);
        fireEvent.click(openWrap);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('shows the checking status while loading, then applies defaults to the arriving report', () => {
        const empty: DataIssuesReport = {
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
        };
        const { rerender } = render(<Harness report={empty} loading />);

        expect(screen.getByRole('status').textContent).toBe('Checking data…');
        expect(screen.queryByText('Nothing to fix')).toBeNull();
        expect((applyButton() as HTMLButtonElement).disabled).toBe(true);

        rerender(<Harness report={report} loading={false} />);

        expect(screen.getByText('5 selected')).toBeTruthy();
        expect((applyButton() as HTMLButtonElement).disabled).toBe(false);
    });

    it('lists invalid-board pomodoros one per row with their target board or blocking card', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: {
                fixable: [
                    {
                        _id: 's1',
                        startTime: new Date(2026, 0, 2, 10, 0).getTime(),
                        boardId: 'b1',
                        boardName: 'Work',
                    },
                ],
                blocked: [
                    {
                        _id: 's4',
                        startTime: new Date(2026, 0, 4, 8, 0).getTime(),
                        cards: [{ _id: 'c1', title: 'Old task' }],
                        reason: 'detached',
                    },
                ],
            },
        });

        expect(screen.getByText('Pomodoros with an invalid board (2)')).toBeTruthy();
        expect(screen.getByText('Can be fixed automatically (1)')).toBeTruthy();
        expect(screen.getByText('Handle their cards first (1)')).toBeTruthy();
        expect(
            screen.getByText('(pomodoro id: s1) 2026-01-02 10:00 → Work (board id: b1)')
        ).toBeTruthy();
        expect(
            screen.getByText(
                '(pomodoro id: s4) 2026-01-04 08:00 → Old task · (card id: c1) · from deleted boards / lists'
            )
        ).toBeTruthy();
        const checkbox = screen.getByRole('checkbox', {
            name: '(pomodoro id: s1) 2026-01-02 10:00 → Work (board id: b1)',
        }) as HTMLInputElement;
        expect(checkbox.checked).toBe(true);
        // Only the fixable row has a checkbox; the blocked row is read-only.
        expect(screen.queryByRole('checkbox', { name: /^\(pomodoro id: s4\)/ })).toBeNull();
    });

    it('sends the selected invalid-board pomodoros and announces how many were fixed', async () => {
        repairData.mockResolvedValue({
            removedCards: [],
            removedLists: [],
            updatedCards: {},
            updatedLists: {},
            updatedBoards: {},
            removedMoves: 0,
            repairedRefs: 0,
            fixedBoardSessions: 1,
        });
        const fixable: FixableInvalidBoardSession[] = [
            {
                _id: 's1',
                startTime: new Date(2026, 0, 2, 10, 0).getTime(),
                boardId: 'b1',
                boardName: 'Work',
            },
            {
                _id: 's2',
                startTime: new Date(2026, 0, 3, 9, 0).getTime(),
                boardId: 'b1',
                boardName: 'Work',
            },
        ];
        const blocked: BlockedInvalidBoardSession[] = [
            {
                _id: 's4',
                startTime: new Date(2026, 0, 4, 8, 0).getTime(),
                cards: [{ _id: 'c1', title: 'Old task' }],
                reason: 'orphan',
            },
        ];
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: { fixable, blocked },
        });

        // Both fixable pomodoros start checked; the blocked one has no checkbox.
        expect(screen.getByText('2 selected')).toBeTruthy();
        fireEvent.click(screen.getByRole('checkbox', { name: /^\(pomodoro id: s2\)/ }));
        expect(screen.getByText('1 selected')).toBeTruthy();

        fireEvent.click(applyButton());
        expect(confirmText()).toContain('1 pomodoro with an invalid board');
        await acceptConfirm();

        expect(repairData).toHaveBeenCalledWith(
            expect.objectContaining({ boardSessionIds: ['s1'] })
        );
        expect(await screen.findByText(/fixed the board of 1 pomodoro/)).toBeTruthy();
    });

    it('shows the section with zero counts and an empty fixable subgroup', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: {
                fixable: [],
                blocked: [
                    {
                        _id: 's4',
                        startTime: new Date(2026, 0, 4, 8, 0).getTime(),
                        cards: [{ _id: 'c1', title: 'Old task' }],
                        reason: 'ambiguous',
                    },
                ],
            },
        });

        expect(screen.getByText('Pomodoros with an invalid board (1)')).toBeTruthy();
        expect(screen.getByText('Can be fixed automatically (0)')).toBeTruthy();
        expect(screen.getByText('Handle their cards first (1)')).toBeTruthy();
        expect(
            screen.getByText(/\(pomodoro id: s4\) 2026-01-04 08:00 .*cards on different boards/)
        ).toBeTruthy();
        expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('does not report the data as clean when only invalid-board pomodoros need attention', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: {
                fixable: [
                    {
                        _id: 's1',
                        startTime: new Date(2026, 0, 2, 10, 0).getTime(),
                        boardId: 'b1',
                        boardName: 'Work',
                    },
                ],
                blocked: [],
            },
        });

        expect(screen.queryByText('Nothing to fix')).toBeNull();
        expect(screen.queryByText(/Pick what to fix/)).toBeNull();
        expect(screen.getByText('Pomodoros with an invalid board (1)')).toBeTruthy();
    });

    it('shows no subgroup under the section when there is nothing to fix', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
            invalidBoardSessions: { fixable: [], blocked: [] },
        });

        expect(screen.getByText('Pomodoros with an invalid board (0)')).toBeTruthy();
        expect(screen.queryByText(/Can be fixed automatically/)).toBeNull();
        expect(screen.queryByText(/Handle their cards first/)).toBeNull();
    });

    // Regression: every row used to present its id in a different shape (bare
    // suffix, separate line, arrow text), so two ids in one row were unlabelled.
    it('shows the card id beside its title and the orphan list with its id on its own line', () => {
        renderDialog({
            detachedCards: [
                {
                    _id: 'c1',
                    title: '调研',
                    spentHours: 1.5,
                    sessionCount: 2,
                    listTitle: '旧清单',
                    listId: 'l9',
                },
            ],
            orphanCards: [{ _id: 'c2', title: '旧草稿', spentHours: 0, sessionCount: 0 }],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('Cards (2)')).toBeTruthy();
        expect(screen.getByText('调研 · (card id: c1)')).toBeTruthy();
        expect(screen.getByText('旧清单 · (list id: l9)')).toBeTruthy();
        expect(screen.getByText('1.5h · 2 pomodoros')).toBeTruthy();
        expect(screen.getByText('旧草稿 · (card id: c2)')).toBeTruthy();
        expect(screen.getByText('No time recorded')).toBeTruthy();
    });

    it('labels a list row with its own id', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [{ _id: 'l1', title: '待办' }],
            moves: { total: 0, cardCount: 0 },
            dangling: [],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('待办 · (list id: l1)')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: '待办 · (list id: l1)' })).toBeTruthy();
    });

    it('labels each dangling owner and dead id with its kind', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [
                {
                    kind: 'boardLists',
                    ownerId: 'b1',
                    ownerTitle: '工作',
                    count: 3,
                    ids: [
                        { id: 'goneList', times: 1 },
                        { id: 'goneList2', times: 2 },
                    ],
                },
                {
                    kind: 'listCards',
                    ownerId: 'l2',
                    ownerTitle: '进行中',
                    count: 1,
                    ids: [{ id: 'goneCard', times: 1 }],
                },
            ],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('工作 · (board id: b1) · 3 invalid list references')).toBeTruthy();
        expect(screen.getByText('(list id: goneList)')).toBeTruthy();
        expect(screen.getByText('(list id: goneList2) ×2')).toBeTruthy();
        expect(screen.getByText('进行中 · (list id: l2) · 1 invalid card reference')).toBeTruthy();
        expect(screen.getByText('(card id: goneCard)')).toBeTruthy();
    });

    // Regression: the group heading and confirmation counted owner rows while
    // the repair result (and toast) counted the entries actually dropped.
    it('counts dangling references by entries in the heading and confirmation', () => {
        renderDialog({
            detachedCards: [],
            orphanCards: [],
            lists: [],
            moves: { total: 0, cardCount: 0 },
            dangling: [
                {
                    kind: 'cardSessions',
                    ownerId: 'c1',
                    ownerTitle: '调研',
                    count: 3,
                    ids: [{ id: 'goneA', times: 3 }],
                },
                {
                    kind: 'cardSessions',
                    ownerId: 'c2',
                    ownerTitle: '复盘',
                    count: 5,
                    ids: [{ id: 'goneB', times: 5 }],
                },
            ],
            appHours: { over: 0, under: 0 },
        });

        expect(screen.getByText('Dangling references (8)')).toBeTruthy();
        // Leave only the first owner selected: the confirmation counts its
        // entries (3), not its row (1) and not the other owner's entries.
        fireEvent.click(
            screen.getByRole('checkbox', {
                name: '复盘 · (card id: c2) · 5 invalid pomodoro references',
            })
        );
        fireEvent.click(applyButton());
        expect(confirmText()).toContain('3 references');
        expect(confirmText()).not.toContain('5 references');
    });
});
