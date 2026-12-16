import * as React from 'react';

/**
 * Runs `onInactive` when the window loses focus or the document becomes hidden.
 *
 * Minimizing or hiding the window takes the pointer off screen without
 * dispatching `mouseleave`, so hover state painted from the last pointer
 * position survives until the pointer re-enters the window. Components that
 * paint hover state reset it here instead (which is also why the title bar
 * buttons avoid CSS `:hover`).
 */
export function useWindowInactive(onInactive: () => void): void {
    React.useEffect(() => {
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                onInactive();
            }
        };
        window.addEventListener('blur', onInactive);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            window.removeEventListener('blur', onInactive);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [onInactive]);
}
