import React from 'react';
import styled from 'styled-components';
import { Input, Popover } from 'antd';
import type { InputRef } from 'antd';
import { AntdIcon as Icon } from '../antdIcon';
import { useI18n } from '../../i18n';
import { getPopupContainer } from '../popupLayer';
import { BoardMarkIcon, getBoardIconOption } from './boardMarks';

const MarkRow = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
`;

const MarkButton = styled.button`
    flex: none;
    width: 34px;
    height: 34px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border: 1px solid var(--pl-border);
    border-radius: 6px;
    background-color: var(--pl-bg-elevated);
    color: var(--pl-text-secondary);
    font-size: 16px;
    cursor: pointer;

    &:hover {
        border-color: var(--pl-primary);
        color: var(--pl-text);
    }
`;

interface MarkFieldProps extends Omit<React.ComponentPropsWithoutRef<typeof Input>, 'ref'> {
    leading?: React.ReactNode;
}

/**
 * Form control that puts the mark trigger to the left of the input while
 * forwarding everything rc-field-form injects to the Input itself. Shared by
 * the board name field and the card title field.
 */
export const MarkField = React.forwardRef<InputRef, MarkFieldProps>(({ leading, ...rest }, ref) => (
    <MarkRow>
        {leading}
        <Input ref={ref} {...rest} />
    </MarkRow>
));
MarkField.displayName = 'MarkField';

/** Accessible names of the trigger, supplied by each editor's i18n block. */
export interface MarkTriggerLabels {
    trigger: string;
    triggerWithIcon: (icon: string) => string;
}

export interface MarkTriggerProps {
    icon: string | undefined;
    /** Effective colour of the icon shown on the trigger. */
    color: string;
    labels: MarkTriggerLabels;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    renderPanel: (requestClose: () => void) => React.ReactNode;
}

/**
 * The mark trigger and its popover, shared by the board and card editors.
 * Closing via the panel (Escape) hands the focus back to the trigger.
 */
export const MarkTrigger: React.FC<MarkTriggerProps> = ({
    icon,
    color,
    labels,
    open,
    onOpenChange,
    renderPanel,
}) => {
    const { t } = useI18n();
    const buttonRef = React.useRef<HTMLButtonElement | null>(null);
    const requestClose = React.useCallback(() => {
        onOpenChange(false);
        buttonRef.current?.focus();
    }, [onOpenChange]);
    const selectedIcon = getBoardIconOption(icon);
    const label = selectedIcon ? labels.triggerWithIcon(t(selectedIcon.labelKey)) : labels.trigger;

    return (
        <Popover
            trigger="click"
            open={open}
            onOpenChange={onOpenChange}
            placement="bottomLeft"
            arrow={false}
            destroyOnHidden
            getPopupContainer={getPopupContainer}
            content={renderPanel(requestClose)}
        >
            <MarkButton
                ref={buttonRef}
                type="button"
                aria-label={label}
                aria-haspopup="dialog"
                aria-expanded={open}
            >
                {selectedIcon ? (
                    <BoardMarkIcon icon={selectedIcon.key} color={color} size={17} />
                ) : (
                    <Icon type={'plus'} />
                )}
            </MarkButton>
        </Popover>
    );
};
