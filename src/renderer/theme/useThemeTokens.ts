import * as React from 'react';
import { getThemeTokens, subscribeTheme } from './applyTheme';
import { ThemeTokens } from './tokens';

/**
 * Palette of the active theme as JavaScript values.
 *
 * Needed by everything that paints outside of CSS: `<canvas>` (echarts labels,
 * wordcloud), SVG presentation attributes (which cannot resolve `var(--pl-*)`)
 * and antd's ConfigProvider tokens. Subscribing to `applyTheme` instead of
 * watching `data-theme` ensures two themes with the same light/dark base still
 * update these consumers.
 */
export function useThemeTokens(): { tokens: ThemeTokens; isDark: boolean } {
    const tokens = React.useSyncExternalStore(subscribeTheme, getThemeTokens, getThemeTokens);
    return { tokens, isDark: tokens.base === 'dark' };
}
