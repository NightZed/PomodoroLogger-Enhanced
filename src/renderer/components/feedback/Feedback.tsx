import * as React from 'react';
import { App as AntdApp, Button, Checkbox, Popconfirm } from 'antd';
import { dialogMotionProps } from '../AppModal';
import { getPopupContainer } from '../popupLayer';
import { FEEDBACK_MESSAGES } from './messages';
import { requestWindowAttention } from './attention';
import { t } from '../../i18n';
import {
    FEEDBACK_ICON_COLORS,
    FEEDBACK_ICONS,
    FEEDBACK_MODAL_CLASS,
    FEEDBACK_TEXT_CLASS,
    FEEDBACK_WIDTH,
    TOAST_DURATION,
    feedbackKindClass,
} from './tokens';
import {
    AlertOptions,
    BusyOptions,
    ConfirmCheckboxOptions,
    ConfirmOptions,
    ConfirmPopoverProps,
    FeedbackKind,
    NoticeOptions,
    ToastOptions,
} from './type';

/**
 * The single entry point for every in-app notification.
 *
 * Three channels cover everything the app has to say, each with one fixed
 * behaviour (so callers never have to decide about position, lifetime or
 * styling again):
 *
 * - `toast`   transient receipt of an action, auto dismisses (top center);
 * - `notice`  persistent background status with optional actions (top right);
 * - `confirm` / `alert`  blocking decision / acknowledgement (centered, masked).
 *
 * `ConfirmPopover` is the in-place variant of `confirm`, for destructive
 * buttons that live next to the thing they delete.
 *
 * All copy of these surfaces is selectable: the antd overrides in
 * `theme/globalStyle.ts` restore `user-select: text` for them, and every text
 * node is wrapped in `FEEDBACK_TEXT_CLASS`.
 */

/**
 * Keeps the overlays inside the window instead of letting antd portal them to
 * `<body>`, which would put them outside the content layer and therefore outside
 * the content opacity (see `popupLayer.ts`).
 *
 * The Ant Design App receives this resolver for messages and notifications;
 * modal calls receive it directly. The lookup stays lazy so the container can
 * be created by Application before the first overlay opens.
 */
type FeedbackAppApi = ReturnType<typeof AntdApp.useApp>;

let feedbackAppApi: FeedbackAppApi | undefined;

export const FeedbackContextBridge: React.FC = () => {
    feedbackAppApi = AntdApp.useApp();
    // The window-recovery handler is registered by `Application`, not here:
    // that component already owns the window flags and the thunks, and
    // importing `Timer/action` from this module would close a cycle
    // (`Timer/action` -> `errorReporting` -> `feedback` -> `Feedback`).
    return null;
};

const getFeedbackAppApi = (): FeedbackAppApi => {
    if (!feedbackAppApi) {
        throw new Error(
            'Feedback APIs are unavailable. Mount FeedbackContextBridge inside an Ant Design App.'
        );
    }
    return feedbackAppApi;
};

const kindIcon = (kind: FeedbackKind) => {
    const IconComponent = FEEDBACK_ICONS[kind];
    return <IconComponent style={{ color: FEEDBACK_ICON_COLORS[kind] }} />;
};

const dialogClassName = (kind?: FeedbackKind) =>
    [FEEDBACK_MODAL_CLASS, feedbackKindClass(kind)].filter(Boolean).join(' ');

/** Transient receipt of an action; auto dismisses. */
export const toast = ({
    content,
    kind = 'info',
    duration = TOAST_DURATION,
    key,
    onClose,
}: ToastOptions): void => {
    getFeedbackAppApi().message.open({
        type: kind,
        content: <span className={FEEDBACK_TEXT_CLASS}>{content}</span>,
        icon: kindIcon(kind),
        duration,
        key,
        onClose,
    });
};

/** Persistent status of a background job. */
export const notice = ({
    title,
    description,
    kind = 'info',
    duration = 0,
    key,
    actions,
    placement = 'topRight',
    onClose,
}: NoticeOptions): void => {
    if (kind === 'error') {
        // Only errors earn a window change: they carry the log location the
        // user has to act on, and a notice is wider than the mini strip.
        requestWindowAttention('error');
    }

    getFeedbackAppApi().notification.open({
        key,
        // `theme/globalStyle.ts` colors an error notice by this class. The
        // notification has no mask, so it is the one channel that cannot be
        // dismissed by a stray click -- which is why errors use it.
        className: feedbackKindClass(kind),
        title,
        description:
            description === undefined ? undefined : (
                <div className={FEEDBACK_TEXT_CLASS}>{description}</div>
            ),
        icon: kindIcon(kind),
        duration,
        actions,
        placement,
        onClose,
    });
};

/** Closes a notice opened with the same key. */
export const closeNotice = (key: string): void => {
    getFeedbackAppApi().notification.destroy(key);
};

/**
 * Confirm body: renders the optional "don't ask again" style check box, which
 * needs its own state (antd's confirm body is stateless).
 */
const ConfirmContent: React.FC<{
    content?: React.ReactNode;
    checkbox?: ConfirmCheckboxOptions;
}> = ({ content, checkbox }) => {
    const [checked, setChecked] = React.useState(checkbox?.checked ?? false);
    const onCheckboxChange = (e: { target: { checked: boolean } }) => {
        setChecked(e.target.checked);
        if (checkbox && checkbox.onChange) {
            checkbox.onChange(e.target.checked);
        }
    };

    return (
        <div className={FEEDBACK_TEXT_CLASS}>
            {content}
            {checkbox ? (
                <div style={{ marginTop: 12 }}>
                    <Checkbox checked={checked} onChange={onCheckboxChange}>
                        {checkbox.label}
                    </Checkbox>
                </div>
            ) : undefined}
        </div>
    );
};

/**
 * Footer for a confirmation whose work shows a static progress label instead
 * of a spinner (see `ConfirmOptions.pendingText`).
 *
 * antd's default OK button turns into a loading spinner and closes as soon as
 * `onOk` returns a promise, with no way to opt out. This pair of buttons keeps
 * the same layout (rendered inside antd's own confirm button row) but locks
 * both buttons and the dialog while the work runs, and only closes when the
 * promise settles.
 */
const PendingFooter: React.FC<{
    okText: React.ReactNode;
    cancelText: React.ReactNode;
    pendingText: string;
    onOk?: () => void | Promise<unknown>;
    onCancel?: () => void;
    close: () => void;
    lock: () => void;
}> = ({ okText, cancelText, pendingText, onOk, onCancel, close, lock }) => {
    const [pending, setPending] = React.useState(false);

    const handleOk = async (): Promise<void> => {
        if (pending) {
            return;
        }
        if (!onOk) {
            close();
            return;
        }
        let result: void | Promise<unknown>;
        try {
            result = onOk();
        } catch (error) {
            close();
            throw error;
        }
        if (result !== undefined && typeof (result as PromiseLike<unknown>).then === 'function') {
            setPending(true);
            lock();
            try {
                await result;
            } finally {
                close();
            }
            return;
        }
        close();
    };

    const handleCancel = (): void => {
        if (pending) {
            return;
        }
        close();
        onCancel?.();
    };

    return (
        <>
            <Button onClick={handleCancel} disabled={pending}>
                {cancelText}
            </Button>
            <Button
                type="primary"
                autoFocus
                onClick={() => {
                    void handleOk();
                }}
                disabled={pending}
            >
                {pending ? pendingText : okText}
            </Button>
        </>
    );
};

/**
 * Blocking decision with OK / Cancel.
 *
 * Clicking the mask (the empty area around the dialog) dismisses it and runs
 * `onCancel`, exactly like the Cancel button: a decision dialog has to be as
 * easy to back out of as it is to confirm, and there is no work in progress
 * that a stray click could destroy. `alert` keeps its mask closed instead --
 * there it is the only acknowledgement there is.
 */
export const confirm = ({
    title,
    content,
    kind = 'info',
    okText = t('common.ok'),
    cancelText = t('common.cancel'),
    pendingText,
    checkbox,
    width = FEEDBACK_WIDTH,
    onOk,
    onCancel,
}: ConfirmOptions) => {
    // A mini window hides this dialog entirely; see `attention.ts`.
    requestWindowAttention('confirm');

    const base = {
        ...dialogMotionProps,
        className: dialogClassName(kind),
        title,
        content: <ConfirmContent content={content} checkbox={checkbox} />,
        icon: kindIcon(kind),
        okText,
        cancelText,
        width,
        centered: true,
        mask: { closable: true },
        onCancel,
        getContainer: getPopupContainer,
    };

    if (pendingText === undefined) {
        return getFeedbackAppApi().modal.confirm({ ...base, onOk });
    }

    const control: { instance?: ReturnType<FeedbackAppApi['modal']['confirm']> } = {};
    const close = (): void => {
        control.instance?.destroy();
    };
    control.instance = getFeedbackAppApi().modal.confirm({
        ...base,
        footer: () => (
            <PendingFooter
                okText={okText}
                cancelText={cancelText}
                pendingText={pendingText}
                onOk={onOk}
                onCancel={onCancel}
                close={close}
                lock={() =>
                    control.instance?.update({ mask: { closable: false }, keyboard: false })
                }
            />
        ),
    });
    return control.instance;
};

/**
 * Blocking in-progress overlay: a centered dialog with the warning icon and a
 * static status line on the same translucent mask as confirm / alert.
 *
 * It has no buttons, no close control and ignores Esc and mask clicks: the
 * caller is mid-write and the window must stay still until the promise settles.
 * Open and close paint once (the shared dialog motion is animation-free) --
 * never put a continuous spinner here, a transparent window repaints whole
 * frames for it.
 *
 * Returns the closer; calling `busy` while one is open replaces it, so only
 * one overlay can ever exist.
 */
let activeBusy: { destroy: () => void } | undefined;

export const busy = ({ title, description }: BusyOptions): (() => void) => {
    // The strongest attention tier: a blocking mask cannot be shown in mini or
    // tray, so those recover the window first (see `attention.ts`).
    requestWindowAttention('confirm');

    activeBusy?.destroy();
    const instance = getFeedbackAppApi().modal.info({
        ...dialogMotionProps,
        className: dialogClassName('warning'),
        title,
        content:
            description === undefined ? undefined : (
                <div className={FEEDBACK_TEXT_CLASS} role="status">
                    {description}
                </div>
            ),
        icon: kindIcon('warning'),
        footer: null,
        closable: false,
        keyboard: false,
        mask: { closable: false },
        width: FEEDBACK_WIDTH,
        centered: true,
        getContainer: getPopupContainer,
    });
    let closed = false;
    const handle = {
        destroy: () => {
            if (!closed) {
                closed = true;
                instance.destroy();
            }
        },
    };
    activeBusy = handle;
    return () => {
        if (activeBusy === handle) {
            activeBusy = undefined;
        }
        handle.destroy();
    };
};

/** Blocking information with a single acknowledgement button. */
export const alert = ({
    title,
    content,
    kind = 'info',
    okText = t('common.ok'),
    width = FEEDBACK_WIDTH,
    actions,
    onOk,
}: AlertOptions) => {
    // Same reason as `confirm`: the mini window cannot show it.
    requestWindowAttention('confirm');

    return getFeedbackAppApi().modal.info({
        ...dialogMotionProps,
        className: dialogClassName(kind),
        title,
        content: (
            <div className={FEEDBACK_TEXT_CLASS}>
                {content}
                {/* Below the text rather than in antd's footer: that container
                    is right aligned, and a secondary action belongs next to
                    the content it refers to. */}
                {actions ? <div style={{ marginTop: 12 }}>{actions}</div> : null}
            </div>
        ),
        icon: kindIcon(kind),
        okText,
        width,
        centered: true,
        mask: { closable: false },
        onOk,
        getContainer: getPopupContainer,
    });
};

/**
 * In-place confirmation (antd Popconfirm) with the shared wording and styling.
 * `ref` is forwarded so callers can open it programmatically, e.g. from a
 * context menu item (`ref.current.setVisible(true)`).
 */
export const ConfirmPopover = React.forwardRef<any, ConfirmPopoverProps>((props, ref) => {
    const {
        title = FEEDBACK_MESSAGES.confirm.defaultTitle,
        onConfirm,
        onCancel,
        okText = t('common.ok'),
        cancelText = t('common.cancel'),
        placement = 'top',
        children,
    } = props;
    return (
        <Popconfirm
            ref={ref}
            title={<span className={FEEDBACK_TEXT_CLASS}>{title}</span>}
            okText={okText}
            cancelText={cancelText}
            placement={placement}
            onConfirm={onConfirm}
            onCancel={onCancel}
            getPopupContainer={getPopupContainer}
        >
            {children}
        </Popconfirm>
    );
});
ConfirmPopover.displayName = 'ConfirmPopover';
