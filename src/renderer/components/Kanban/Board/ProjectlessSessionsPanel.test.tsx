import * as React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ProjectlessSessionsPanel } from './ProjectlessSessionsPanel';
import { dialogTitled, renderSessionDialog } from '../../SessionEditor/SessionEditor.testSupport';

const boards = {
    b1: { _id: 'b1', name: 'Project A', lists: [], createdTime: 1 },
    b2: { _id: 'b2', name: 'Project B', lists: [], createdTime: 2 },
} as any;

const summary = (id: string, hour: number) => ({
    _id: id,
    startTime: new Date(2026, 10, 11, hour, 0).getTime(),
    spentTimeInHour: 0.5,
});

const applyEdits = jest.fn();
let applySessionEdits: jest.SpyInstance;
const chooseRecord = jest.fn();

const renderPanel = (
    rows = [summary('s1', 9), summary('s2', 10)],
    total = rows.length,
    over: {
        onClose?: () => void;
        loadRecord?: jest.Mock;
        loading?: boolean;
        failed?: boolean;
    } = {}
) => {
    const loadRecord =
        over.loadRecord ??
        jest.fn().mockResolvedValue({ _id: 's1', startTime: Date.now(), apps: {} });
    const view = renderSessionDialog(
        <ProjectlessSessionsPanel
            open
            onClose={over.onClose ?? jest.fn()}
            rows={rows}
            total={total}
            hasMore={false}
            loading={over.loading ?? false}
            failed={over.failed ?? false}
            loadingMore={false}
            onLoadMore={jest.fn()}
            applyEdits={applyEdits}
            cards={{} as any}
            boards={boards}
            loadRecord={loadRecord}
            chooseRecord={chooseRecord}
        />,
        { boards }
    );
    return { ...view, loadRecord };
};

/** Clicks Save and accepts the confirmation dialog the user would see. */
const save = async (view: ReturnType<typeof render>): Promise<void> => {
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    await screen.findAllByText('Apply these changes?');
    await act(async () => {
        fireEvent.click(
            within(dialogTitled('Apply these changes?')).getByRole('button', { name: 'OK' })
        );
    });
};

beforeEach(() => {
    jest.clearAllMocks();
    applySessionEdits = jest.spyOn(window.api as any, 'applySessionEdits').mockResolvedValue({
        deleted: [],
        sessions: [{ _id: 's1', boardId: 'b2' }],
        updatedCards: {},
        updatedBoards: {},
    });
});

afterEach(() => {
    applySessionEdits.mockRestore();
    cleanup();
});

describe('ProjectlessSessionsPanel', () => {
    it('lists the sessions with their time and no project', () => {
        const view = renderPanel();

        expect(view.getByText('2026-11-11 09:00')).toBeTruthy();
        expect(view.getByText('2026-11-11 10:00')).toBeTruthy();
        expect(view.getAllByRole('button', { name: 'No project' })).toHaveLength(2);
    });

    it('sends the picked project with the save', async () => {
        const view = renderPanel();

        fireEvent.click(view.getAllByRole('button', { name: 'No project' })[0]);
        await screen.findByText('Choose a project');
        fireEvent.click(
            within(dialogTitled('Choose a project')).getByRole('option', { name: 'Project B' })
        );

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([{ _id: 's1', boardId: 'b2' }]);
    });

    it('waits for the first page before showing the empty text', () => {
        const loading = renderPanel([], 0, { loading: true });
        expect(loading.queryByText('No pomodoros are missing a project')).toBeNull();
        expect(loading.getByText('Loading pomodoros…')).toBeTruthy();

        loading.unmount();
        const empty = renderPanel([], 0);
        expect(empty.getByText('No pomodoros are missing a project')).toBeTruthy();
    });

    it('says the first page failed instead of pretending nothing is here', () => {
        const view = renderPanel([], 0, { failed: true });

        expect(view.getByText('Could not load the pomodoros without a project')).toBeTruthy();
        expect(view.queryByText('No pomodoros are missing a project')).toBeNull();
    });
});
