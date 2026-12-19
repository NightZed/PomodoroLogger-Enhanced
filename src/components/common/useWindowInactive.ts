import * as React from 'react';
import { flushSync } from 'react-dom';

const listeners = new Set<() => void>();
let installed = false;

/**
 * Runs every registered inactive handler now, in one synchronous commit.
 *
 * Called when the window is about to be minimized or closed while it is still
 * visible: the frame the system keeps for the next restore must not carry the
 * hover highlight or an open hint. Waiting for `blur` / `visibilitychange`
 * lands after the window is already on its way out, and an async React commit
 * can land after the window has stopped painting, so the reset has to reach
 * the DOM before the window action leaves.
 */
export function announceWindowInactive(): void {
    flushSync(() => {
        for (const listener of listeners) {
            listener();
        }
    });
}

function installWindowListeners(): void {
    if (installed) {
        return;
    }
    installed = true;
    window.addEventListener('blur', announceWindowInactive);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            announceWindowInactive();
        }
    });
}

/**
 * Runs `onInactive` when the window loses focus or the document becomes hidden.
 *
 * Minimizing or hiding the window takes the pointer off screen without
 * dispatching `mouseleave`, so hover state painted from the last pointer
 * position survives until the pointer re-enters the window. Components that
 * paint hover state reset it here instead (which is also why the title bar
 * buttons avoid CSS `:hover`).
 *
 * A restore does not dispatch a fresh `mouseenter` for the element the pointer
 * was already over when the window went away (Chromium still has it as the
 * hover target), so components that use this hook also resync from `mousemove`
 * on their trigger.
 */
export function useWindowInactive(onInactive: () => void): void {
    React.useEffect(() => {
        installWindowListeners();
        listeners.add(onInactive);
        return () => {
            listeners.delete(onInactive);
        };
    }, [onInactive]);
}
