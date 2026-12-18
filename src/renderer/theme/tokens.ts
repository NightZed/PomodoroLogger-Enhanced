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
    /** Accent color (progress ring, highlights). */
    accent: string;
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

/**
 * Maps the built-in theme ids stored by earlier versions (`day` / `night`) to
 * their current names. Unknown ids pass through unchanged.
 */
export function normalizeThemeId(themeId: string): string;
export function normalizeThemeId(themeId: string | undefined): string | undefined;
export function normalizeThemeId(themeId: string | undefined): string | undefined {
    if (themeId === 'day') {
        return LIGHT_THEME_ID;
    }
    if (themeId === 'night') {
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

export const DARK_TREEMAP_COLORS = [
    '#E23E57',
    '#F07B3F',
    '#F0D43A',
    '#729D39',
    '#7DA87B',
    '#2EB872',
    '#326765',
    '#47555E',
    '#2C2E3E',
    '#5C5470',
    '#8B2F97',
    '#8A1253',
    '#E03E36',
    '#F0B775',
    '#616F39',
    '#83B271',
    '#8AAE92',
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
 * Light theme -- matches the colors the app used before theming was introduced,
 * so the light appearance stays untouched.
 */
export const lightTokens: ThemeTokens = {
    base: 'light',
    bg: '#f5f5f5',
    bgElevated: '#ffffff',
    bgSunken: '#eaeaea',
    bgHover: 'rgba(0, 0, 0, 0.04)',
    text: 'rgba(0, 0, 0, 0.85)',
    textSecondary: '#555555',
    textTertiary: '#999999',
    border: '#dfdfdf',
    primary: '#1890ff',
    accent: '#87d068',
    shadow: 'rgba(0, 0, 0, 0.15)',
    treemapColors: LIGHT_TREEMAP_COLORS,
};

/** Dark theme -- follows the antd 4 dark palette for a familiar look. */
export const darkTokens: ThemeTokens = {
    base: 'dark',
    bg: '#141414',
    bgElevated: '#1f1f1f',
    bgSunken: '#262626',
    bgHover: 'rgba(255, 255, 255, 0.08)',
    text: 'rgba(255, 255, 255, 0.7)',
    textSecondary: 'rgba(255, 255, 255, 0.55)',
    textTertiary: 'rgba(255, 255, 255, 0.35)',
    border: '#303030',
    primary: '#177ddc',
    accent: '#49aa19',
    shadow: 'rgba(0, 0, 0, 0.45)',
    treemapColors: DARK_TREEMAP_COLORS,
};

export const BUILTIN_THEMES: ThemeDefinition[] = [
    { id: LIGHT_THEME_ID, name: 'Light', builtin: true, tokens: lightTokens },
    { id: DARK_THEME_ID, name: 'Dark', builtin: true, tokens: darkTokens },
];
