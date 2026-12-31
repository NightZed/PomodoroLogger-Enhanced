/**
 * Theme tokens.
 *
 * Every surface of the app is expressed through these semantic tokens. They are
 * written to the document as CSS custom properties (`--pl-bg`, `--pl-text`, ...)
 * by `applyTheme`, so switching theme is a plain CSS variable update: Ant
 * Design's ConfigProvider and our own styled-components read the same palette.
 *
 * `ThemeTokens` is intentionally a small, semantic set instead of a 1:1 mirror of
 * antd's variables: it keeps the antd overrides maintainable and leaves room for
 * user defined themes later on.
 */
export type ThemeBase = 'light' | 'dark';

export const APP_FONT_FAMILY =
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Microsoft YaHei', " +
    "'Helvetica Neue', Arial, 'Noto Sans', sans-serif, 'Apple Color Emoji', " +
    "'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'";

/**
 * Alpha of the hover wash laid over a kanban card, per theme base. Shared by
 * the CSS variable (`--pl-card-hover`) and the tinted card fade colour so the
 * two stay in step.
 */
export const CARD_HOVER_WASH_ALPHA: Record<ThemeBase, number> = {
    dark: 0.0625,
    light: 0.0392,
};

/** Shared exam-pen red for the accuracy ring, history month stat and brief-card bars. */
export const SIGNAL_RED = '#e53935';

export interface ThemeTokens {
    /** Tells whether the theme is a light or a dark one. */
    base: ThemeBase;
    /** Page background. */
    bg: string;
    /** Raised surfaces: cards, modals, popovers, dropdowns. */
    bgElevated: string;
    /** Sunken surfaces: the timer sider, inputs, board columns. */
    bgSunken: string;
    /** Hover background of list rows / menu items. */
    bgHover: string;
    /** Primary text. */
    text: string;
    /** Secondary text (labels, hints). */
    textSecondary: string;
    /** Tertiary text (timestamps, disabled). */
    textTertiary: string;
    /** Borders and dividers. */
    border: string;
    /** Brand / selection color. */
    primary: string;
    /**
     * Text/knob color on solid primary backgrounds (primary buttons, checked
     * switches). Pastel dark themes pair a light primary with dark text so the
     * label stays readable. Exposed as `--pl-on-primary` and antd's
     * `colorTextLightSolid`.
     */
    onPrimary: string;
    /** Accent color (success, selection, highlights). */
    accent: string;
    /** Text color on solid accent backgrounds (selected picker rows). */
    onAccent: string;
    /** Shadow color of raised surfaces. */
    shadow: string;
    /** Fixed palette shared by all treemap hierarchy levels. */
    treemapColors?: string[];
}

/**
 * A named theme. Built-in themes ship with the app and are not editable.
 * User defined themes are kept in `settingDB` (see `Setting.customThemes`) so
 * that they travel with the regular data export.
 */
export interface ThemeDefinition {
    id: string;
    name: string;
    builtin?: boolean;
    tokens: ThemeTokens;
}

export const LIGHT_THEME_ID = 'light';
export const DARK_THEME_ID = 'dark';
export const GITHUB_DARK_THEME_ID = 'github-dark';
export const CATPPUCCIN_LATTE_THEME_ID = 'catppuccin-latte';
export const ROSE_PINE_DAWN_THEME_ID = 'rose-pine-dawn';
export const ROSE_PINE_MAIN_THEME_ID = 'rose-pine-main';
export const RADIX_PINK_LIGHT_THEME_ID = 'radix-pink-light';
export const RADIX_PINK_DARK_THEME_ID = 'radix-pink-dark';
export const EVERFOREST_LIGHT_THEME_ID = 'everforest-light';
export const EVERFOREST_DARK_THEME_ID = 'everforest-dark';

/**
 * Maps theme ids stored by earlier versions (`day` / `night`, plus removed
 * presets) to their current fallback. Unknown ids pass through unchanged.
 */
export function normalizeThemeId(themeId: string): string;
export function normalizeThemeId(themeId: string | undefined): string | undefined;
export function normalizeThemeId(themeId: string | undefined): string | undefined {
    if (themeId === 'day' || themeId === 'github-light' || themeId === 'gruvbox-light') {
        return LIGHT_THEME_ID;
    }
    if (themeId === 'night' || themeId === 'catppuccin-mocha' || themeId === 'gruvbox-dark') {
        return DARK_THEME_ID;
    }
    return themeId;
}

export const LIGHT_TREEMAP_COLORS = [
    '#FFA3AC',
    '#FECEA8',
    '#EDEBCA',
    '#D2EA9B',
    '#A9ECA2',
    '#ADF7D1',
    '#8BCFCC',
    '#A1D9FF',
    '#DFE2FE',
    '#E8D3FF',
    '#EAA3FC',
    '#ED93CB',
    '#FAD3CF',
    '#E8D5B7',
    '#DBF094',
    '#AED09E',
    '#C4E3CB',
    '#9EE6CF',
    '#C7F5FF',
    '#8DC6FF',
    '#CFCBF1',
    '#D7AEF3',
    '#FFADED',
    '#FEC8D8',
];

/**
 * Dark-theme treemap palette. The brightest slots (2, 3, 5, 6, 14, 16, 17)
 * are toned down in brightness and saturation from the original hand-picked
 * palette so light labels stay readable; the other slots are unchanged.
 */
export const DARK_TREEMAP_COLORS = [
    '#E23E57',
    '#DF7A47',
    '#AB9400',
    '#729D39',
    '#799E77',
    '#37A86C',
    '#326765',
    '#47555E',
    '#2C2E3E',
    '#5C5470',
    '#8B2F97',
    '#8A1253',
    '#E03E36',
    '#BC8C54',
    '#616F39',
    '#77A068',
    '#7D9C84',
    '#557669',
    '#00818A',
    '#1A2F4B',
    '#27253D',
    '#4A266A',
    '#891180',
    '#C3195D',
];

/**
 * The theme a fresh install starts with. Following the OS preference is on by
 * default (see `createDefaultSettings`), so this only decides the fallback: the
 * theme used when the system reports neither light nor dark, and the theme the
 * settings page shows while "follow system" is off.
 */
export const DEFAULT_THEME_ID = LIGHT_THEME_ID;

/**
 * Radix Light -- Slate neutrals + Blue accent, with the primary taken from the
 * high-contrast step (blue 11) so links and button labels stay legible.
 * Palette: https://www.radix-ui.com/colors (MIT).
 */
export const lightTokens: ThemeTokens = {
    base: 'light',
    bg: '#f0f0f3',
    bgElevated: '#ffffff',
    bgSunken: '#e8e8ec',
    bgHover: 'rgba(15, 15, 30, 0.04)',
    text: '#1c2024',
    textSecondary: '#60646c',
    textTertiary: '#80838d',
    border: '#e0e1e6',
    primary: '#0d74ce',
    onPrimary: '#ffffff',
    accent: '#218358',
    onAccent: '#ffffff',
    shadow: 'rgba(0, 0, 0, 0.15)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/**
 * Radix Dark -- Slate neutrals + Indigo accent.
 * Palette: https://www.radix-ui.com/colors (MIT).
 */
export const darkTokens: ThemeTokens = {
    base: 'dark',
    bg: '#111113',
    bgElevated: '#18191b',
    bgSunken: '#212225',
    bgHover: 'rgba(255, 255, 255, 0.08)',
    text: '#edeef0',
    textSecondary: '#b0b4ba',
    textTertiary: '#777b84',
    border: '#2e3135',
    primary: '#3e63dd',
    onPrimary: '#ffffff',
    accent: '#30a46c',
    onAccent: '#111113',
    shadow: 'rgba(0, 0, 0, 0.5)',
    treemapColors: DARK_TREEMAP_COLORS,
};

/**
 * GitHub Dark -- Primer's Soft Dark (dark_dimmed) tokens: a muted blue-charcoal
 * canvas, softer text and borders for low-light comfort. The accent is the
 * foreground blue paired with dark button text, like the pastel dark palettes.
 * Page = canvas default, sunken = canvas muted, elevated = canvas overlay:
 * the canvas must stay the darkest layer, as in the other dark themes (the
 * palette's inset layer would be darker than the page).
 * Palette: https://primer.style/foundations/color (MIT).
 */
export const githubDarkTokens: ThemeTokens = {
    base: 'dark',
    bg: '#212830',
    bgElevated: '#2a313c',
    bgSunken: '#262c36',
    bgHover: 'rgba(145, 152, 161, 0.12)',
    text: '#d1d7e0',
    textSecondary: '#9198a1',
    textTertiary: '#656c76',
    border: '#3d444d',
    primary: '#478be6',
    onPrimary: '#151b23',
    accent: '#347d39',
    onAccent: '#ffffff',
    shadow: 'rgba(1, 4, 9, 0.5)',
    treemapColors: DARK_TREEMAP_COLORS,
};

/**
 * Catppuccin Latte -- the light flavour of Catppuccin. Page = mantle, raised
 * surfaces = base, sunken surfaces = crust, following the palette's own layer
 * order.
 * Palette: https://catppuccin.com/palette (MIT).
 */
export const catppuccinLatteTokens: ThemeTokens = {
    base: 'light',
    bg: '#e6e9ef',
    bgElevated: '#eff1f5',
    bgSunken: '#dce0e8',
    bgHover: 'rgba(76, 79, 105, 0.07)',
    text: '#4c4f69',
    textSecondary: '#5c5f77',
    textTertiary: '#7c7f93',
    border: '#ccd0da',
    primary: '#1e66f5',
    onPrimary: '#ffffff',
    accent: '#40a02b',
    onAccent: '#11111b',
    shadow: 'rgba(76, 79, 105, 0.18)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/**
 * Radix Pink Light -- Pink surfaces and accent (Pink 11) with Mauve neutrals.
 * Palette: https://www.radix-ui.com/colors (MIT).
 */
export const radixPinkLightTokens: ThemeTokens = {
    base: 'light',
    bg: '#fff7fc',
    bgElevated: '#fffcfe',
    bgSunken: '#fce5f3',
    bgHover: 'rgba(59, 10, 42, 0.05)',
    text: '#3b0a2a',
    textSecondary: '#65636d',
    textTertiary: '#84828e',
    border: '#f9d8ec',
    primary: '#cd1d8d',
    onPrimary: '#ffffff',
    accent: '#d6409f',
    onAccent: '#ffffff',
    shadow: 'rgba(59, 10, 42, 0.14)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/**
 * Radix Pink Dark -- deep plum surfaces with the pastel Pink 11 primary and
 * dark button text.
 * Palette: https://www.radix-ui.com/colors (MIT).
 */
export const radixPinkDarkTokens: ThemeTokens = {
    base: 'dark',
    bg: '#1f121b',
    bgElevated: '#451a37',
    bgSunken: '#3a182f',
    bgHover: 'rgba(254, 235, 247, 0.08)',
    text: '#feebf7',
    textSecondary: '#b5b2bc',
    textTertiary: '#7c7a85',
    border: '#601d48',
    primary: '#f65cb6',
    onPrimary: '#1f121b',
    accent: '#e34ba9',
    onAccent: '#1f121b',
    shadow: 'rgba(0, 0, 0, 0.5)',
    treemapColors: DARK_TREEMAP_COLORS,
};

/**
 * Everforest Light -- warm paper with forest green and muted accents.
 * Palette: https://github.com/sainnhe/everforest (MIT).
 */
export const everforestLightTokens: ThemeTokens = {
    base: 'light',
    bg: '#f4f0d9',
    bgElevated: '#fdf6e3',
    bgSunken: '#e6e2cc',
    bgHover: 'rgba(92, 106, 114, 0.07)',
    text: '#5c6a72',
    textSecondary: '#708089',
    textTertiary: '#939f91',
    border: '#e0dcc7',
    primary: '#3a94c5',
    onPrimary: '#2d353b',
    accent: '#8da101',
    onAccent: '#2d353b',
    shadow: 'rgba(92, 106, 114, 0.16)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/**
 * Everforest Dark -- green-gray background with forest green primary.
 * Palette: https://github.com/sainnhe/everforest (MIT).
 */
export const everforestDarkTokens: ThemeTokens = {
    base: 'dark',
    bg: '#2d353b',
    bgElevated: '#3d484d',
    bgSunken: '#343f44',
    bgHover: 'rgba(211, 198, 170, 0.08)',
    text: '#d3c6aa',
    textSecondary: '#9da9a0',
    textTertiary: '#859289',
    border: '#475258',
    primary: '#a7c080',
    onPrimary: '#2d353b',
    accent: '#a7c080',
    onAccent: '#2d353b',
    shadow: 'rgba(0, 0, 0, 0.45)',
    treemapColors: DARK_TREEMAP_COLORS,
};

/**
 * Rosé Pine Dawn -- the light flavour of Rosé Pine.
 * Palette: https://rosepinetheme.com/palette (MIT).
 */
export const rosePineDawnTokens: ThemeTokens = {
    base: 'light',
    bg: '#faf4ed',
    bgElevated: '#fffaf3',
    bgSunken: '#f2e9e1',
    bgHover: 'rgba(87, 82, 121, 0.07)',
    text: '#575279',
    textSecondary: '#797593',
    textTertiary: '#9893a5',
    border: '#dfdad9',
    primary: '#907aa9',
    onPrimary: '#ffffff',
    accent: '#286983',
    onAccent: '#ffffff',
    shadow: 'rgba(87, 82, 121, 0.16)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/**
 * Rosé Pine Main -- the dark flavour of Rosé Pine. The pastel iris is used as
 * the primary with the base color as button text.
 * Palette: https://rosepinetheme.com/palette (MIT).
 */
export const rosePineMainTokens: ThemeTokens = {
    base: 'dark',
    bg: '#191724',
    bgElevated: '#1f1d2e',
    bgSunken: '#26233a',
    bgHover: 'rgba(224, 222, 244, 0.08)',
    text: '#e0def4',
    textSecondary: '#908caa',
    textTertiary: '#6e6a86',
    // Between overlay and highlight-med: the official highlight-med is too
    // loud for full-width card outlines on this dark background.
    border: '#33304a',
    primary: '#c4a7e7',
    onPrimary: '#191724',
    accent: '#31748f',
    onAccent: '#ffffff',
    shadow: 'rgba(0, 0, 0, 0.5)',
    treemapColors: DARK_TREEMAP_COLORS,
};

export const BUILTIN_THEMES: ThemeDefinition[] = [
    { id: LIGHT_THEME_ID, name: 'Radix Light', builtin: true, tokens: lightTokens },
    {
        id: CATPPUCCIN_LATTE_THEME_ID,
        name: 'Catppuccin Latte',
        builtin: true,
        tokens: catppuccinLatteTokens,
    },
    {
        id: ROSE_PINE_DAWN_THEME_ID,
        name: 'Rosé Pine Dawn',
        builtin: true,
        tokens: rosePineDawnTokens,
    },
    {
        id: RADIX_PINK_LIGHT_THEME_ID,
        name: 'Radix Pink Light',
        builtin: true,
        tokens: radixPinkLightTokens,
    },
    {
        id: EVERFOREST_LIGHT_THEME_ID,
        name: 'Everforest Light',
        builtin: true,
        tokens: everforestLightTokens,
    },
    { id: DARK_THEME_ID, name: 'Radix Dark', builtin: true, tokens: darkTokens },
    { id: GITHUB_DARK_THEME_ID, name: 'GitHub Dark', builtin: true, tokens: githubDarkTokens },
    {
        id: ROSE_PINE_MAIN_THEME_ID,
        name: 'Rosé Pine Main',
        builtin: true,
        tokens: rosePineMainTokens,
    },
    {
        id: RADIX_PINK_DARK_THEME_ID,
        name: 'Radix Pink Dark',
        builtin: true,
        tokens: radixPinkDarkTokens,
    },
    {
        id: EVERFOREST_DARK_THEME_ID,
        name: 'Everforest Dark',
        builtin: true,
        tokens: everforestDarkTokens,
    },
];

/** Light or dark base of a built-in theme; unknown ids (custom themes) fall back to light. */
export function themeBaseOf(themeId: string | undefined): ThemeBase {
    const id = normalizeThemeId(themeId);
    const theme = BUILTIN_THEMES.find((candidate) => candidate.id === id);
    return theme ? theme.tokens.base : 'light';
}

/**
 * Resolves the independent light/dark palette preferences from a stored
 * settings row. Older builds only stored the active `themeId`; that value seeds
 * the preference of its own base, and the other base keeps its factory default.
 */
export function resolveStoredThemeIds(stored: {
    themeId?: unknown;
    lightThemeId?: unknown;
    darkThemeId?: unknown;
}): { lightThemeId: string; darkThemeId: string } {
    const legacy =
        typeof stored.themeId === 'string' ? normalizeThemeId(stored.themeId) : undefined;
    const legacyBase = legacy === undefined ? undefined : themeBaseOf(legacy);
    const light =
        typeof stored.lightThemeId === 'string' ? normalizeThemeId(stored.lightThemeId) : undefined;
    const dark =
        typeof stored.darkThemeId === 'string' ? normalizeThemeId(stored.darkThemeId) : undefined;

    return {
        lightThemeId: light ?? (legacyBase === 'light' ? legacy! : LIGHT_THEME_ID),
        darkThemeId: dark ?? (legacyBase === 'dark' ? legacy! : DARK_THEME_ID),
    };
}
