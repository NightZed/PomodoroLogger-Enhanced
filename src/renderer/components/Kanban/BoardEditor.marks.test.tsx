import * as React from 'react';
import { App as AntdApp } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form } from 'antd';
import { EditKanbanForm } from './BoardEditor';
import { FeedbackContextBridge } from '../feedback/Feedback';

const FeedbackProviders = ({ children }: { children: React.ReactNode }) => (
    <AntdApp>
        <FeedbackContextBridge />
        {children}
    </AntdApp>
);

const renderEditor = (ui: React.ReactElement) => render(ui, { wrapper: FeedbackProviders });

const Harness = (props: {
    visible?: boolean;
    onSave?: jest.Mock;
    icon?: string;
    color?: string;
    colorStyle?: 'stripe' | 'tint' | 'border';
    boardName?: string;
}) => {
    const [form] = Form.useForm();
    return (
        <EditKanbanForm
            boardId="board-1"
            boardName={props.boardName ?? 'Work'}
            icon={props.icon}
            color={props.color}
            colorStyle={props.colorStyle}
            form={form}
            visible={props.visible ?? true}
            isCreating={false}
            onSave={props.onSave ?? jest.fn()}
            onCancel={jest.fn()}
            onDelete={jest.fn()}
            nameValidator={() => true}
        />
    );
};

describe('EditKanbanForm board mark', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    const openPanel = (name: string | RegExp = 'Board mark') => {
        fireEvent.click(screen.getByRole('button', { name }));
    };

    it('shows one trigger left of the name field and opens the single mark panel', async () => {
        renderEditor(<Harness />);

        const trigger = screen.getByRole('button', { name: 'Board mark' });
        const name = screen.getByRole('textbox', { name: 'Name' });
        // The trigger precedes the name input in the name row.
        expect(
            trigger.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
        expect(screen.queryByRole('button', { name: /color/i })).toBeNull();

        openPanel();

        expect(await screen.findByRole('button', { name: 'Reading' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'No icon' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Default' })).toBeTruthy();
        for (let i = 1; i <= 10; i += 1) {
            expect(screen.getByRole('button', { name: `Preset color ${i}` })).toBeTruthy();
        }
        expect(screen.getByRole('button', { name: 'Custom color' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'No style' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Left stripe' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Tint background' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Tinted border' })).toBeTruthy();
    });

    it('keeps the panel open while choosing icon, color and style', async () => {
        renderEditor(<Harness />);
        openPanel();
        await screen.findByRole('button', { name: 'Reading' });

        fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
        expect(screen.getByRole('button', { name: 'Board mark · Reading' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Reading' }).getAttribute('aria-pressed')).toBe(
            'true'
        );

        fireEvent.click(screen.getByRole('button', { name: 'Preset color 2' }));
        expect(
            screen.getByRole('button', { name: 'Preset color 2' }).getAttribute('aria-pressed')
        ).toBe('true');
        expect(screen.getByRole('button', { name: 'Default' }).getAttribute('aria-pressed')).toBe(
            'false'
        );

        fireEvent.click(screen.getByRole('button', { name: 'Left stripe' }));
        expect(
            screen.getByRole('button', { name: 'Left stripe' }).getAttribute('aria-pressed')
        ).toBe('true');

        // Still open after all three picks.
        expect(screen.getByRole('button', { name: 'Reading' })).toBeTruthy();
    });

    it('closes on Escape and returns focus to the trigger', async () => {
        renderEditor(<Harness />);
        const trigger = screen.getByRole('button', { name: 'Board mark' });
        fireEvent.click(trigger);
        await screen.findByRole('button', { name: 'Reading' });

        fireEvent.keyDown(screen.getByRole('button', { name: 'Reading' }), { key: 'Escape' });

        await waitFor(() => expect(screen.queryByRole('button', { name: 'Reading' })).toBeNull());
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Board mark' }));
    });

    it('saves icon, color and style with the form and discards them on cancel', async () => {
        const onSave = jest.fn();
        const { rerender } = renderEditor(<Harness onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        await screen.findByRole('button', { name: 'Reading' });
        fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
        fireEvent.click(screen.getByRole('button', { name: 'Preset color 2' }));
        fireEvent.click(screen.getByRole('button', { name: 'Left stripe' }));

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: 'Work',
                    icon: 'read',
                    color: '#f2d600',
                    colorStyle: 'stripe',
                })
            )
        );

        // Reopening an unconfigured board starts from its saved (empty) marks,
        // not from the cancelled draft.
        rerender(<Harness visible={false} />);
        rerender(<Harness visible={true} />);
        expect(screen.getByRole('button', { name: 'Board mark' })).toBeTruthy();
    });

    it('accepts a custom hex color from the picker', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        openPanel();
        await screen.findByRole('button', { name: 'Custom color' });
        fireEvent.click(screen.getByRole('button', { name: 'Custom color' }));
        const nameInput = screen.getByRole('textbox', { name: 'Name' });
        const description = screen.getByRole('textbox', { name: 'Description' });
        let hex: HTMLElement | undefined;
        await waitFor(() => {
            hex = screen
                .getAllByRole('textbox')
                .find((box) => box !== nameInput && box !== description);
            expect(hex).toBeDefined();
        });
        fireEvent.change(hex!, { target: { value: 'ABCDEF' } });
        fireEvent.blur(hex!);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() =>
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ color: '#abcdef' }))
        );
    });

    it('seeds the panel from the board marks and clears them via the panel', async () => {
        const onSave = jest.fn();
        renderEditor(<Harness icon="code" color="#eb5a46" colorStyle="tint" onSave={onSave} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
            target: { value: 'Work' },
        });

        expect(screen.getByRole('button', { name: 'Board mark · Code' })).toBeTruthy();
        openPanel('Board mark · Code');
        await screen.findByRole('button', { name: 'Code' });
        expect(screen.getByRole('button', { name: 'Code' }).getAttribute('aria-pressed')).toBe(
            'true'
        );
        expect(
            screen.getByRole('button', { name: 'Tint background' }).getAttribute('aria-pressed')
        ).toBe('true');

        fireEvent.click(screen.getByRole('button', { name: 'No icon' }));
        fireEvent.click(screen.getByRole('button', { name: 'Default' }));
        fireEvent.click(screen.getByRole('button', { name: 'No style' }));
        expect(screen.getByRole('button', { name: 'Board mark' })).toBeTruthy();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        });
        await waitFor(() => {
            const saved = onSave.mock.calls[0][0];
            expect(saved.icon).toBeUndefined();
            expect(saved.color).toBeUndefined();
            expect(saved.colorStyle).toBeUndefined();
        });
    });
});
