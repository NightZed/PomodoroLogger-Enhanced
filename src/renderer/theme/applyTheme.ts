import {
    BUILTIN_THEMES,
    DARK_THEME_ID,
    LIGHT_THEME_ID,
    lightTokens,
    normalizeThemeId,
    ThemeBase,
    ThemeDefinition,
    ThemeTokens,
} from './tokens';

type ColorTokenKey = Exclude<keyof ThemeTokens, 'base' | 'treemapColors'>;

/** token name -> css custom property. `base` is exposed as `data-theme`. */
const CSS_VAR_NAMES: { [K in ColorTokenKey]: string } = {
    bg: '--pl-bg',
    bgElevated: '--pl-bg-elevated',
    bgSunken: '--pl-bg-sunken',
    bgHover: '--pl-bg-hover',
    text: '--pl-text',
    textSecondary: '--pl-text-secondary',
    textTertiary: '--pl-text-tertiary',
    border: '--pl-border',
    primary: '--pl-primary',
    onPrimary: '--pl-on-primary',
    accent: '--pl-accent',
    onAccent: '--pl-on-accent',
    shadow: '--pl-shadow',
};

/** `system` keeps Chromium in sync with the OS preference. */
export type ThemeSource = ThemeBase | 'system';

const colorTokenKeys = Object.keys(CSS_VAR_NAMES) as ColorTokenKey[];

/**
 * Tokens of the theme currently applied. CSS surfaces resolve the variables
 * directly, but canvas / SVG / antd need the palette as JavaScript values; this
 * is the single source those consumers subscribe to.
 */
let activeTokens: ThemeTokens = lightTokens;
const themeListeners = new Set<() => void>();

export function getThemeTokens(): ThemeTokens {
    return activeTokens;
}

export function subscribeTheme(listener: () => void): () => void {
    themeListeners.add(listener);
    return () => {
        themeListeners.delete(listener);
    };
}

export function systemPrefersDark(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Flat `{ '--pl-bg': '#141414', ... }` view of a theme, handy for tests. */
export function toCssVariables(tokens: ThemeTokens): { [name: string]: string } {
    const vars: { [name: string]: string } = {};
    for (const key of colorTokenKeys) {
        vars[CSS_VAR_NAMES[key]] = tokens[key];
    }

    return vars;
}

/**
 * Writes the tokens to `document.documentElement` and keeps Chromium's own
 * surfaces (scrollbars, native form controls, `prefers-color-scheme`) in sync.
 */
export function applyTheme(tokens: ThemeTokens, themeSource: ThemeSource): void {
    if (typeof document !== 'undefined' && document.documentElement) {
        const root = document.documentElement;
        const vars = toCssVariables(tokens);
        for (const name in vars) {
            root.style.setProperty(name, vars[name]);
        }

        root.setAttribute('data-theme', tokens.base);
    }

    // Chromium's own surfaces (scrollbars, native controls, media queries) are
    // switched by the main process; the renderer only paints the CSS tokens.
    if (typeof window !== 'undefined' && window.api?.setNativeTheme) {
        window.api.setNativeTheme(themeSource);
    }

    activeTokens = tokens;
    themeListeners.forEach((listener) => listener());
}

export function findThemeDefinition(
    themeId: string | undefined,
    customThemes?: ThemeDefinition[]
): ThemeDefinition | undefined {
    const all = customThemes ? BUILTIN_THEMES.concat(customThemes) : BUILTIN_THEMES;
    const id = normalizeThemeId(themeId);
    return all.find((theme) => theme.id === id);
}

/**
 * Picks the tokens that should be displayed right now.
 *
 * Built-in themes cannot be edited, and user defined themes are not implemented
 * yet -- `customThemes` is the hook they will be read from. When following the
 * system, the OS preference chooses which of the two saved palette preferences
 * (light / dark) is used, so each side can be a different built-in family.
 */
export function resolveTheme(
    themeId: string | undefined,
    followSystemTheme: boolean,
    customThemes?: ThemeDefinition[],
    lightThemeId?: string,
    darkThemeId?: string
): { tokens: ThemeTokens; source: ThemeSource; themeId: string } {
    if (followSystemTheme) {
        const dark = systemPrefersDark();
        const preferred = findThemeDefinition(
            dark
                ? (normalizeThemeId(darkThemeId) ?? DARK_THEME_ID)
                : (normalizeThemeId(lightThemeId) ?? LIGHT_THEME_ID),
            customThemes
        );
        const theme = preferred ?? findThemeDefinition(dark ? DARK_THEME_ID : LIGHT_THEME_ID)!;
        return { tokens: theme.tokens, source: 'system', themeId: theme.id };
    }

    const theme = findThemeDefinition(themeId, customThemes);
    if (theme) {
        return { tokens: theme.tokens, source: theme.tokens.base, themeId: theme.id };
    }

    const fallback = findThemeDefinition(undefined, customThemes);
    if (fallback) {
        return { tokens: fallback.tokens, source: fallback.tokens.base, themeId: fallback.id };
    }

    // Should not happen: the built-in list is never empty. Order is light first,
    // so the fallback is the theme the app ships with.
    const light = BUILTIN_THEMES[0];
    return { tokens: light.tokens, source: light.tokens.base, themeId: light.id };
}
