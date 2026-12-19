import React from 'react';
import { Tooltip, TooltipProps } from 'antd';
import { useWindowInactive } from '../useWindowInactive';

/**
 * Hover hints fall into two kinds, and the difference is how often the text is
 * worth reading a second time:
 *
 * - `static` (the default) — the same sentence on every hover: a button's
 *   action, a toggle's name. It is learned once, so it waits
 *   `HINT_STATIC_DELAY_MS` before opening and a pointer sweeping a toolbar no
 *   longer flashes a label over every icon it crosses.
 * - `live` — the label follows the data behind the trigger: a card's full
 *   title, a pomodoro's time and efficiency, the current timer state. Waiting
 *   to read changed content defeats the purpose, so it opens on the first
 *   frame, like the treemap and calendar labels.
 *
 * Everything else is shared: Hint owns the trigger (antd's own enter delay plus
 * zoom/fade reads as lag) and skips antd's transition entirely (see
 * `INSTANT_MOTION`).
 *
 * An empty label returns the child unchanged: antd would otherwise keep an
 * empty overlay in the DOM and wire hover handlers for nothing.
 */
export const HINT_STATIC_DELAY_MS = 400;

/**
 * Hints open and close without antd's zoom transition.
 *
 * Collapsing the CSS animation to 0s in GlobalStyle still made rc-motion wait
 * for an `animationend` frame before unmounting the overlay. When the window
 * hid
 * (minimize / close to tray) while a hint was open, that leave transition was
 * suspended; restoring the window resumed it and the hint vanished a frame
 * later. An empty `motionName` makes `CSSMotion.isSupportTransition` false, so
 * the overlay is hidden in the same commit as `open` becomes false.
 */
const INSTANT_MOTION = { motionName: '' };

export type HintKind = 'static' | 'live';

export interface HintProps {
    label?: React.ReactNode;
    children: React.ReactElement;
    /** `static` waits `HINT_STATIC_DELAY_MS`; `live` opens immediately. */
    kind?: HintKind;
    placement?: TooltipProps['placement'];
    /** Long text (a description) needs room; short button labels keep the default. */
    maxWidth?: number;
    /** Escape hatch for layers that must sit above a specific stacking context. */
    getPopupContainer?: TooltipProps['getPopupContainer'];
    zIndex?: number;
}

/** The handlers Hint chains onto the trigger element. */
interface HintTriggerProps {
    onMouseEnter?: React.MouseEventHandler;
    onMouseLeave?: React.MouseEventHandler;
    onMouseMove?: React.MouseEventHandler;
}

export const Hint = (props: HintProps) => {
    const {
        label,
        children,
        kind = 'static',
        placement,
        maxWidth,
        getPopupContainer,
        zIndex,
    } = props;
    const [open, setOpen] = React.useState(false);
    const openRef = React.useRef(false);
    const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    const cancelPendingOpen = React.useCallback(() => {
        if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    const close = React.useCallback(() => {
        cancelPendingOpen();
        openRef.current = false;
        setOpen(false);
    }, [cancelPendingOpen]);

    const startOpen = () => {
        if (kind === 'live') {
            openRef.current = true;
            setOpen(true);
            return;
        }
        timerRef.current = setTimeout(() => {
            timerRef.current = null;
            openRef.current = true;
            setOpen(true);
        }, HINT_STATIC_DELAY_MS);
    };

    /**
     * Minimizing or hiding the window takes the pointer off screen without
     * dispatching `mouseleave` to the trigger it was over. A pending dwell
     * timer would still open the hint in the hidden window, and an already
     * open hint would stay on screen after restore until the pointer re-enters
     * the window and Chromium recomputes the hover chain.
     */
    useWindowInactive(close);

    React.useEffect(
        () => () => {
            cancelPendingOpen();
        },
        [cancelPendingOpen]
    );

    const empty =
        label === undefined || label === null || (typeof label === 'string' && label.trim() === '');

    if (empty) {
        return children;
    }

    const trigger = React.cloneElement(children as React.ReactElement<HintTriggerProps>, {
        onMouseEnter: (event: React.MouseEvent) => {
            (children.props as HintTriggerProps).onMouseEnter?.(event);
            // Re-entering before the delay elapsed restarts it rather than
            // leaving a stale timer that would open over the next element.
            cancelPendingOpen();
            startOpen();
        },
        onMouseMove: (event: React.MouseEvent) => {
            (children.props as HintTriggerProps).onMouseMove?.(event);
            // Restoring the window does not dispatch mouseenter for the
            // trigger the pointer was already over when the window went away
            // (Chromium still has it as the hover target), so the first
            // mousemove on it is the only sign the pointer is back.
            if (openRef.current || timerRef.current !== null) {
                return;
            }
            startOpen();
        },
        onMouseLeave: (event: React.MouseEvent) => {
            (children.props as HintTriggerProps).onMouseLeave?.(event);
            close();
        },
    });

    return (
        <Tooltip
            open={open}
            trigger={[]}
            title={label}
            placement={placement}
            getPopupContainer={getPopupContainer}
            motion={INSTANT_MOTION}
            styles={
                maxWidth === undefined && zIndex === undefined
                    ? undefined
                    : {
                          root: {
                              ...(maxWidth === undefined ? {} : { maxWidth }),
                              ...(zIndex === undefined ? {} : { zIndex }),
                          },
                      }
            }
        >
            {trigger}
        </Tooltip>
    );
};
