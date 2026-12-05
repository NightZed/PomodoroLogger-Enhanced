import * as React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ProjectlessSessionsPanel } from './ProjectlessSessionsPanel';
import { feedback } from '../../feedback';

jest.mock('../../feedback', () => ({
    ...jest.requireActual('../../feedback'),
    feedback: { confirm: jest.fn(), toast: jest.fn(), notice: jest.fn(), alert: jest.fn() },
}));

jest.mock('../CardPicker', () => ({
    CardPicker: ({ open, onPick }: any) =>
        open ? (
            <>
                <button onClick={() => onPick('c1')}>Pick Card One</button>
                <button onClick={() => onPick(undefined)}>Pick no card</button>
            </>
        ) : null,
}));

jest.mock('../ProjectPicker', () => ({
    ProjectPicker: ({ open, onPick }: any) =>
        open ? (
            <>
                <button onClick={() => onPick('b2')}>Pick Project B</button>
                <button onClick={() => onPick(undefined)}>Pick no project</button>
            </>
        ) : null,
}));

jest.mock('../../Timer/PomodoroNumView', () => ({
    PomodoroNumView: ({ pomodoros, chooseRecord }: any) => (
        <button onClick={() => chooseRecord(pomodoros[0])}>Sankey {pomodoros[0]._id}</button>
    ),
}));

const cards = {
    c1: {
        _id: 'c1',
        title: 'Card One',
        content: '',
        sessionIds: [],
        spentTimeInHour: { estimated: 0, actual: 0 },
    },
};

const boards = {
    b1: { _id: 'b1', name: 'Project A' },
    b2: { _id: 'b2', name: 'Project B' },
};

const summary = (id: string, hour: number) => ({
    _id: id,
    startTime: new Date(2026, 10, 11, hour, 0).getTime(),
    spentTimeInHour: 0.5,
});

const onSaved = jest.fn();
const applyEdits = jest.fn();
const applySessionEdits = jest.fn();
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
    const view = render(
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
            onSaved={onSaved}
            applyEdits={applyEdits}
            cards={cards}
            boards={boards as any}
            loadRecord={loadRecord}
            chooseRecord={chooseRecord}
        />
    );
    return { ...view, loadRecord };
};

/** Runs the last confirm dialog's OK action, so the transaction fires. */
const acceptConfirm = async () => {
    const options = (feedback.confirm as jest.Mock).mock.calls[0][0];
    await act(async () => {
        await options.onOk();
    });
};

const save = async (view: ReturnType<typeof render>): Promise<void> => {
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    await acceptConfirm();
};

beforeEach(() => {
    jest.clearAllMocks();
    applySessionEdits.mockResolvedValue({
        deleted: [],
        sessions: [{ _id: 's1', boardId: 'b2' }],
        updatedCards: {},
        updatedBoards: {},
    });
    (window as any).api = { ...(window as any).api, applySessionEdits };
});

afterEach(cleanup);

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
        fireEvent.click(view.getByRole('button', { name: 'Pick Project B' }));

        await save(view);

        expect(applySessionEdits).toHaveBeenCalledWith([{ _id: 's1', boardId: 'b2' }]);
    });

    it('waits for the first page before showing the empty text', () => {
        const loading = renderPanel([], 0, { loading: true });
        expect(loading.queryByText('No sessions without a project')).toBeNull();
        expect(loading.getByText('Loading sessions…')).toBeTruthy();

        loading.unmount();
        const empty = renderPanel([], 0);
        expect(empty.getByText('No sessions without a project')).toBeTruthy();
    });

    it('says the first page failed instead of pretending nothing is here', () => {
        const view = renderPanel([], 0, { failed: true });

        expect(view.getByText('Could not load the sessions without a project')).toBeTruthy();
        expect(view.queryByText('No sessions without a project')).toBeNull();
    });
});
