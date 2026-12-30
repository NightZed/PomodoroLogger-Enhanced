import * as React from 'react';
import { App as AntdApp } from 'antd';
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
    type RenderOptions,
} from '@testing-library/react';
import { Form, FormInstance } from 'antd';
import { EditKanbanForm } from './BoardEditor';
import { FeedbackContextBridge } from '../feedback/Feedback';
import { dialogTitled } from '../SessionEditor/SessionEditor.testSupport';

/** The providers the app puts above the editor, so confirm/toast are real. */
const FeedbackProviders = ({ children }: { children: React.ReactNode }) => (
    <AntdApp>
        <FeedbackContextBridge />
        {children}
    </AntdApp>
);

const renderEditor = (ui: React.ReactElement, options?: RenderOptions) =>
    render(ui, { wrapper: FeedbackProviders, ...options });

const createBoardForm = (
    container: HTMLDivElement,
    nameValidator: (name: string) => boolean,
    onSave: jest.Mock
) => {
    const formRef = React.createRef<FormInstance>();
    const FormHarness = () => {
        const [form] = Form.useForm();
        React.useImperativeHandle(formRef, () => form, [form]);
        return (
            <EditKanbanForm
                boardId=""
                form={form}
                visible={true}
                isCreating={true}
                onSave={onSave}
                onCancel={jest.fn()}
                onDelete={jest.fn()}
                nameValidator={nameValidator}
            />
        );
    };

    renderEditor(<FormHarness />, { container });
    return formRef.current!;
};

const EditorHarness = (props: { visible: boolean; isCreating: boolean }) => {
    const [form] = Form.useForm();
    return (
        <EditKanbanForm
            boardId=""
            form={form}
            visible={props.visible}
            isCreating={props.isCreating}
            onSave={jest.fn()}
            onCancel={jest.fn()}
            onDelete={jest.fn()}
            nameValidator={() => true}
        />
    );
};

describe('EditKanbanForm board editor tab', () => {
    const activeTabLabel = () =>
        document.body.querySelector('.ant-tabs-tab-active')?.textContent?.trim();

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it.each([true, false])(
        'reopens on the Edit tab instead of Preview (isCreating=%s)',
        (isCreating) => {
            const { rerender } = renderEditor(
                <EditorHarness visible={true} isCreating={isCreating} />
            );

            const previewTab = Array.from(document.body.querySelectorAll('[role="tab"]')).find(
                (tab) => tab.textContent?.trim() === 'Preview'
            );
            expect(previewTab).toBeDefined();
            fireEvent.click(previewTab!);
            expect(activeTabLabel()).toBe('Preview');

            rerender(<EditorHarness visible={false} isCreating={isCreating} />);
            rerender(<EditorHarness visible={true} isCreating={isCreating} />);
            expect(activeTabLabel()).toBe('Edit');
        }
    );
});

describe('EditKanbanForm field hints', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it('guides empty fields with examples while keeping their labels', () => {
        renderEditor(<EditorHarness visible={true} isCreating={false} />);

        const name = screen.getByRole('textbox', { name: 'Name' });
        const description = screen.getByRole('textbox', { name: 'Description' });

        expect({
            name: name.getAttribute('placeholder'),
            description: description.getAttribute('placeholder'),
        }).toEqual({
            name: 'e.g. Reading notes',
            description: 'What is this board for?',
        });
    });
});

describe('EditKanbanForm board name validation', () => {
    let container: HTMLDivElement;
    let warn: jest.SpyInstance;

    beforeEach(() => {
        container = document.createElement('div');
        warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        warn.mockRestore();
    });

    it.each([
        ['empty', '', 'Please input the name of board!'],
        ['duplicate', 'Existing board', 'Board "Existing board" already exists'],
    ])(
        'keeps the modal open and reports an %s name without an unhandled rejection',
        async (_caseName, name, errorMessage) => {
            const onSave = jest.fn();
            const form = createBoardForm(
                container,
                (candidate) => candidate !== 'Existing board',
                onSave
            );

            act(() => {
                form.setFieldsValue({ name });
            });
            const createButton = screen.getByRole('button', { name: /Create/ });
            await act(async () => {
                fireEvent.click(createButton);
            });

            expect(onSave).not.toHaveBeenCalled();
            await waitFor(() => expect(document.body.textContent).toContain(errorMessage));
            expect(warn.mock.calls.flat().join(' ')).not.toContain('`callback` is deprecated');
        }
    );
});

describe('EditKanbanForm visibility toggle', () => {
    const Harness = (props: { hidden?: boolean; onSave?: jest.Mock }) => {
        const [form] = Form.useForm();
        return (
            <EditKanbanForm
                boardId="board-1"
                boardName="Work"
                hidden={props.hidden}
                form={form}
                visible={true}
                isCreating={false}
                onSave={props.onSave}
                onCancel={jest.fn()}
                onDelete={jest.fn()}
                nameValidator={() => true}
            />
        );
    };

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it('seeds the button from the board, flips it as a draft, and re-seeds on reopen', () => {
        const onSave = jest.fn();
        const { rerender } = renderEditor(<Harness onSave={onSave} />);

        // The label names the action, so a visible board offers "Hide".
        fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
        expect(screen.getByRole('button', { name: 'Show' })).toBeTruthy();

        // Regression: hiding is a draft like the name. Writing here would make
        // Cancel a lie, and the toggle sits inside the form where a submit
        // button would close the dialog by accident.
        expect(onSave).not.toHaveBeenCalled();

        // Reopening on a hidden board starts from that board, not from whatever
        // was toggled in the previous visit.
        rerender(<Harness hidden={true} onSave={onSave} />);
        expect(screen.getByRole('button', { name: 'Show' })).toBeTruthy();
    });

    it('saves the toggled value together with the other fields', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness onSave={onSave} />);

        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Hide' }));

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });

        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Work', hidden: true })
            )
        );
    });
});

describe('EditKanbanForm focus', () => {
    const Harness = (props: { visible: boolean; isCreating: boolean }) => {
        const [form] = Form.useForm();
        return (
            <EditKanbanForm
                boardId=""
                form={form}
                visible={props.visible}
                isCreating={props.isCreating}
                onSave={jest.fn()}
                onCancel={jest.fn()}
                onDelete={jest.fn()}
                nameValidator={() => true}
            />
        );
    };

    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    // Regression: `forceRender` keeps the form mounted while the dialog is
    // closed, so the Input's `autoFocus` never fires and the focus used to
    // stay on the dialog container -- typing the name needed a click first.
    // The name is the reason this dialog opens (a new board has nothing else,
    // an existing one is usually renamed).
    it.each([true, false])('focuses the name on open (isCreating=%s)', (isCreating) => {
        const { rerender } = renderEditor(<Harness visible={false} isCreating={isCreating} />);

        rerender(<Harness visible={true} isCreating={isCreating} />);

        const name = screen.getByRole('textbox', { name: 'Name' });
        expect(document.activeElement).toBe(name);
    });
});

describe('EditKanbanForm delete', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
        jest.clearAllMocks();
    });

    it('names the board in a modal confirm and deletes only after it is accepted', async () => {
        // Deleting used to be an in-place Popconfirm. It sits on a plain button
        // here, but the three delete paths share one confirmation now so the
        // dialog says which board is about to disappear.
        const onDelete = jest.fn();
        const Harness = () => {
            const [form] = Form.useForm();
            return (
                <EditKanbanForm
                    boardId="board-1"
                    boardName="Work"
                    form={form}
                    visible={true}
                    isCreating={false}
                    onSave={jest.fn()}
                    onCancel={jest.fn()}
                    onDelete={onDelete}
                    nameValidator={() => true}
                />
            );
        };

        renderEditor(<Harness />);

        const deleteButton = screen.getByRole('button', { name: /Delete/ });

        await act(async () => {
            fireEvent.click(deleteButton);
        });

        const dialog = dialogTitled('Delete board "Work"?');
        expect(
            within(dialog).getByText('Every list and card of this board will be deleted too.')
        ).toBeTruthy();
        expect(onDelete).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
        });
        await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    });
});
