import { AntdIcon as Icon } from './antdIcon';
import React, { FC } from 'react';
import styled from 'styled-components';
import { COMPACT_TITLE_BAR_HEIGHT, TITLE_BAR_HEIGHT } from './AppTitleBar/tokens';
import { t } from '../i18n';
import { requestClose } from './windowHideIntent';
import { Hint } from '../../components/common/Hint/Hint';
import {
    announceWindowInactive,
    useWindowInactive,
} from '../../components/common/useWindowInactive';

/**
 * Caption buttons (minimize / maximize / close) for the frameless window
 * (`frame: false` in src/main/init.ts). Rendered on the right of the tabs row
 * in normal and compact mode; mini mode has no title bar at all.
 */
const Controls = styled.div<{ $compact: boolean }>`
    /* The tabs row is the window drag region (see Application.tsx); the
       buttons must stay out of it so they remain clickable. */
    -webkit-app-region: no-drag;
    display: flex;
    align-items: stretch;
    height: 100%;

    button {
        width: ${({ $compact }) => `${$compact ? COMPACT_TITLE_BAR_HEIGHT : TITLE_BAR_HEIGHT}px`};
        height: 100%;
        padding: 0;
        border: none;
        background: transparent;
        color: var(--pl-text-secondary);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: default;
        font-size: ${({ $compact }) => ($compact ? '12px' : '14px')};

        /* Hover is a JS class, not CSS :hover: hiding the window while the
           pointer is still on a button never dispatches mouseleave, so :hover
           would stay painted until the pointer re-enters the window. */
        &.is-hovered {
            background-color: var(--pl-bg-hover);
            color: var(--pl-text);
        }

        /* The caption buttons sit on the window edges, where an outside ring
           would be clipped by Main; draw the global ring inside the button. */
        &[data-pressable]:focus-visible {
            outline-offset: -2px;
        }
    }

    button.win-close.is-hovered {
        background-color: #e81123;
        color: #fff;
    }

    button.always-on-top-active {
        color: var(--pl-primary);
    }

    button.always-on-top-active.is-hovered {
        color: var(--pl-primary);
    }
`;

interface Props {
    compact?: boolean;
    /**
     * The window is maximized, so the button offers to restore it. The state
     * arrives from the main process (see `WindowEventName.MaximizedChanged` in
     * `src/main/ipc/type.ts`): on Windows a transparent window is not a real
     * maximized window, so nothing in the renderer can read it locally.
     */
    maximized?: boolean;
    alwaysOnTop?: boolean;
    onToggleAlwaysOnTop?: () => void;
}

type ControlKey = 'pin' | 'minimize' | 'maximize' | 'close';

const WindowControls: FC<Props> = ({
    compact = false,
    maximized = false,
    alwaysOnTop = true,
    onToggleAlwaysOnTop,
}) => {
    const [hovered, setHovered] = React.useState<ControlKey | null>(null);
    const clearHover = React.useCallback(() => setHovered(null), []);
    useWindowInactive(clearHover);

    const controlProps = (key: ControlKey, extra?: string) => ({
        className:
            [extra, hovered === key ? 'is-hovered' : undefined].filter(Boolean).join(' ') ||
            undefined,
        'data-pressable': true,
        onMouseEnter: () => setHovered(key),
        onMouseLeave: () => setHovered((current) => (current === key ? null : current)),
        // Restoring the window does not send mouseenter for the button the
        // pointer was already over when the window went away, so a mousemove
        // is what brings the highlight back after the inactive reset.
        onMouseMove: () => setHovered((current) => (current === key ? current : key)),
    });

    /**
     * Minimize and maximize are handed over immediately. Close goes through
     * `requestClose`, which drops the page content and lets it paint first: the
     * frame painted last is the one the system shows again on restore, and the
     * window must not hide before it carries the dropped panel (see
     * `windowHideIntent.ts`).
     */
    const call = (action: 'minimize' | 'maximize' | 'close') => () => {
        if (action === 'close') {
            requestClose();
            return;
        }

        // The window moves or disappears under the pointer, so no mouseleave
        // arrives; drop the highlight and any open hint before the action
        // paints. `requestClose` does the same for the close path.
        announceWindowInactive();
        window.api.windowAction(action);
    };
    return (
        <Controls $compact={compact}>
            {compact && onToggleAlwaysOnTop ? (
                <Hint
                    label={
                        alwaysOnTop ? t('window.alwaysOnTopDisable') : t('window.alwaysOnTopEnable')
                    }
                >
                    <button
                        type="button"
                        aria-label={
                            alwaysOnTop
                                ? t('window.alwaysOnTopDisable')
                                : t('window.alwaysOnTopEnable')
                        }
                        onClick={onToggleAlwaysOnTop}
                        {...controlProps('pin', alwaysOnTop ? 'always-on-top-active' : undefined)}
                    >
                        <Icon type="pushpin" />
                    </button>
                </Hint>
            ) : undefined}
            <Hint label={t('window.minimize')}>
                <button
                    type="button"
                    aria-label={t('window.minimize')}
                    onClick={call('minimize')}
                    {...controlProps('minimize')}
                >
                    <Icon type="minus" />
                </button>
            </Hint>
            {/* antd 3 has no `restore` icon type: `switcher` draws the standard
                restore-down glyph (a window with another window's corner behind
                it), `border` the single empty frame of maximize. */}
            <Hint label={maximized ? t('window.restore') : t('window.maximize')}>
                <button
                    type="button"
                    aria-label={maximized ? t('window.restore') : t('window.maximize')}
                    onClick={call('maximize')}
                    {...controlProps('maximize')}
                >
                    <Icon type={maximized ? 'switcher' : 'border'} />
                </button>
            </Hint>
            <Hint label={t('window.close')}>
                <button
                    type="button"
                    aria-label={t('window.close')}
                    onClick={call('close')}
                    {...controlProps('close', 'win-close')}
                >
                    <Icon type="close" />
                </button>
            </Hint>
        </Controls>
    );
};

export default WindowControls;
