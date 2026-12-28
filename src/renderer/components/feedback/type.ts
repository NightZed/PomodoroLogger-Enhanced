import * as React from 'react';

/**
 * Semantic flavor of a feedback message.
 *
 * Every channel (`toast`, `notice`, `confirm`, `alert`) derives its icon and
 * accent color from this value, so the same situation always looks the same.
 */
export type FeedbackKind = 'info' | 'success' | 'warning' | 'error';

/**
 * Transient, non blocking receipt of a user action ("Start Focusing",
 * "Paused", "Cannot switch mode while a focus session is paused — continue or
 * stop it first.").
 *
 * Auto dismisses, but stays long enough to be read, and its text can be
 * selected while it is on screen.
 */
export interface ToastOptions {
    content: React.ReactNode;
    /** Defaults to `info`. */
    kind?: FeedbackKind;
    /** Milliseconds on screen; defaults to `TOAST_DURATION`. */
    duration?: number;
    /** Reusing a key updates the existing toast instead of stacking a new one. */
    key?: string;
    onClose?: () => void;
}

/**
 * Persistent, closable status of a background job that may need a follow up
 * action ("Downloading Update", "Update Downloaded", "... needs restart").
 */
export interface NoticeOptions {
    title: React.ReactNode;
    description?: React.ReactNode;
    /** Defaults to `info`. */
    kind?: FeedbackKind;
    /** Defaults to `0`: the notice stays until the user closes it. */
    duration?: number;
    /** Same key -> same slot; repeated updates never stack up. */
    key?: string;
    /** Rendered in the footer, e.g. a "Restart &amp; Install" button. */
    actions?: React.ReactNode;
    /** Defaults to `topRight`, where update news is already expected. */
    placement?: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
    onClose?: () => void;
}

/** Optional opt-out check box rendered above the confirm buttons. */
export interface ConfirmCheckboxOptions {
    label: React.ReactNode;
    /** Initial state; the box keeps track of itself afterwards. */
    checked?: boolean;
    onChange?: (checked: boolean) => void;
}

/**
 * The button action of a blocking dialog.
 *
 * Returning a promise keeps the dialog open until it settles; by default the
 * button shows a loading spinner while it runs. With `pendingText` the dialog
 * closes once the promise settles, whether it resolves or rejects. Either way
 * a rejected promise surfaces as an `unhandledrejection`, so callers handle
 * their own errors and resolve.
 */
export type FeedbackAction = () => void | Promise<unknown>;

/** Blocking decision: keeps title, button order and wording consistent. */
export interface ConfirmOptions {
    title?: React.ReactNode;
    content?: React.ReactNode;
    /** Drives the icon (and its color). Defaults to `info`. */
    kind?: FeedbackKind;
    /** Defaults to `OK`. */
    okText?: string;
    /** Defaults to `Cancel`. */
    cancelText?: string;
    /**
     * In-place progress label for the OK button. When given, a promise from
     * `onOk` no longer shows the loading spinner: the OK button switches to
     * this text and greys out, Cancel greys out too, and the mask and Esc are
     * locked until the promise settles and the dialog closes. Without it the
     * button keeps antd's default loading spinner.
     */
    pendingText?: string;
    checkbox?: ConfirmCheckboxOptions;
    /** Defaults to `FEEDBACK_WIDTH`. */
    width?: number;
    onOk?: FeedbackAction;
    onCancel?: () => void;
}

/**
 * Blocking progress overlay: a read/write is running and the whole window has
 * to stay still until it finishes. There are no buttons and nothing closes
 * it besides the closer returned by `feedback.busy`.
 */
export interface BusyOptions {
    /** Status line, e.g. "Exporting data…". */
    title: React.ReactNode;
    /** Optional secondary line under the status. */
    description?: React.ReactNode;
}

/** Blocking information with a single acknowledgement button. */
export interface AlertOptions {
    title?: React.ReactNode;
    content?: React.ReactNode;
    /** Defaults to `info`. */
    kind?: FeedbackKind;
    /** Defaults to `OK`. */
    okText?: string;
    /** Defaults to `FEEDBACK_WIDTH`. */
    width?: number;
    /**
     * Extra actions rendered under the content, before the OK button (e.g.
     * "Open Log Folder" on a dialog that says the details were logged).
     */
    actions?: React.ReactNode;
    onOk?: FeedbackAction;
}

/** Props of the shared in place confirmation popover. */
export interface ConfirmPopoverProps {
    title?: React.ReactNode;
    onConfirm?: (e?: React.MouseEvent) => void;
    onCancel?: (e?: React.MouseEvent) => void;
    okText?: string;
    cancelText?: string;
    placement?: 'top' | 'topLeft' | 'topRight' | 'bottom' | 'bottomLeft' | 'bottomRight';
    children?: React.ReactNode;
}
