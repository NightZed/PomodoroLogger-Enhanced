import {
    applyTheme,
    findThemeDefinition,
    getThemeTokens,
    resolveTheme,
    systemPrefersDark,
    toCssVariables,
} from './applyTheme';
import {
    BUILTIN_THEMES,
    catppuccinLatteTokens,
    CATPPUCCIN_LATTE_THEME_ID,
    DARK_THEME_ID,
    darkTokens,
    EVERFOREST_DARK_THEME_ID,
    everforestDarkTokens,
    EVERFOREST_LIGHT_THEME_ID,
    GITHUB_DARK_THEME_ID,
    LIGHT_THEME_ID,
    lightTokens,
    normalizeThemeId,
    RADIX_PINK_DARK_THEME_ID,
    RADIX_PINK_LIGHT_THEME_ID,
    resolveStoredThemeIds,
    ROSE_PINE_DAWN_THEME_ID,
    ROSE_PINE_MAIN_THEME_ID,
    themeBaseOf,
    ThemeDefinition,
} from './tokens';

const originalMatchMedia = window.matchMedia;

const customTheme: ThemeDefinition = {
    id: 'custom',
    name: 'Custom',
    tokens: {
        ...BUILTIN_THEMES[0].tokens,
        base: 'dark',
        bg: '#010203',
    },
};

describe('theme/applyTheme', () => {
    afterEach(() => {
        document.documentElement.removeAttribute('data-theme');
        delete (window as any).api?.setNativeTheme;
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: originalMatchMedia,
        });
        jest.restoreAllMocks();
    });

    it('exposes the flat css variable map', () => {
        const vars = toCssVariables(BUILTIN_THEMES[0].tokens);

        expect(vars['--pl-bg']).toBe(BUILTIN_THEMES[0].tokens.bg);
        expect(vars['--pl-text']).toBe(BUILTIN_THEMES[0].tokens.text);
        expect(vars['--pl-primary']).toBe(BUILTIN_THEMES[0].tokens.primary);
        expect(vars['--pl-on-primary']).toBe(BUILTIN_THEMES[0].tokens.onPrimary);
        expect(vars['--pl-on-accent']).toBe(BUILTIN_THEMES[0].tokens.onAccent);
        expect(Object.keys(vars)).toHaveLength(13);
    });

    it('writes the tokens to the document and asks main for the native theme', () => {
        const setNativeTheme = jest.fn();
        (window as any).api = { ...(window as any).api, setNativeTheme };

        applyTheme(customTheme.tokens, 'dark');

        expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
        expect(document.documentElement.style.getPropertyValue('--pl-bg')).toBe('#010203');
        expect(setNativeTheme).toHaveBeenCalledWith('dark');
    });

    it('reads the current desktop preference through matchMedia', () => {
        const matchMedia = jest.fn().mockReturnValue({ matches: true });
        Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia });

        expect(systemPrefersDark()).toBe(true);
        expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    });

    it('resolves the system theme when followSystemTheme is enabled', () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: jest.fn().mockReturnValue({ matches: true }),
        });

        expect(resolveTheme(LIGHT_THEME_ID, true)).toMatchObject({
            source: 'system',
            themeId: DARK_THEME_ID,
        });
    });

    it('resolves a built-in or custom theme by id', () => {
        expect(resolveTheme(LIGHT_THEME_ID, false)).toMatchObject({
            source: 'light',
            themeId: LIGHT_THEME_ID,
        });
        expect(resolveTheme('custom', false, [customTheme])).toMatchObject({
            source: 'dark',
            themeId: 'custom',
        });
    });

    it('falls back to the light theme for an unknown id', () => {
        expect(resolveTheme('missing', false)).toMatchObject({
            themeId: LIGHT_THEME_ID,
            source: 'light',
        });
        expect(findThemeDefinition('missing')).toBeUndefined();
        expect(findThemeDefinition(LIGHT_THEME_ID)).toBe(
            BUILTIN_THEMES.find((theme) => theme.id === LIGHT_THEME_ID)
        );
    });

    // Regression: settings written before the light/dark rename store `day` /
    // `night`, and older preset picks may name removed themes; they must still
    // resolve to a shipped theme instead of falling back to the default.
    it('maps legacy day/night theme ids to the current ids', () => {
        expect(normalizeThemeId('day')).toBe(LIGHT_THEME_ID);
        expect(normalizeThemeId('night')).toBe(DARK_THEME_ID);
        expect(normalizeThemeId('github-light')).toBe(LIGHT_THEME_ID);
        expect(normalizeThemeId('catppuccin-mocha')).toBe(DARK_THEME_ID);
        expect(normalizeThemeId('gruvbox-light')).toBe(LIGHT_THEME_ID);
        expect(normalizeThemeId('gruvbox-dark')).toBe(DARK_THEME_ID);
        expect(normalizeThemeId('custom')).toBe('custom');

        expect(resolveTheme('night', false)).toMatchObject({
            source: 'dark',
            themeId: DARK_THEME_ID,
        });
        expect(findThemeDefinition('day')).toBe(
            BUILTIN_THEMES.find((theme) => theme.id === LIGHT_THEME_ID)
        );
    });

    it('ships the built-in colour schemes with their light/dark base', () => {
        expect(BUILTIN_THEMES.map((theme) => theme.id)).toEqual([
            LIGHT_THEME_ID,
            CATPPUCCIN_LATTE_THEME_ID,
            ROSE_PINE_DAWN_THEME_ID,
            RADIX_PINK_LIGHT_THEME_ID,
            EVERFOREST_LIGHT_THEME_ID,
            DARK_THEME_ID,
            GITHUB_DARK_THEME_ID,
            ROSE_PINE_MAIN_THEME_ID,
            RADIX_PINK_DARK_THEME_ID,
            EVERFOREST_DARK_THEME_ID,
        ]);
        expect({
            latte: themeBaseOf(CATPPUCCIN_LATTE_THEME_ID),
            dawn: themeBaseOf(ROSE_PINE_DAWN_THEME_ID),
            pinkLight: themeBaseOf(RADIX_PINK_LIGHT_THEME_ID),
            everforestLight: themeBaseOf(EVERFOREST_LIGHT_THEME_ID),
            githubDark: themeBaseOf(GITHUB_DARK_THEME_ID),
            main: themeBaseOf(ROSE_PINE_MAIN_THEME_ID),
            pinkDark: themeBaseOf(RADIX_PINK_DARK_THEME_ID),
            everforestDark: themeBaseOf(EVERFOREST_DARK_THEME_ID),
        }).toEqual({
            latte: 'light',
            dawn: 'light',
            pinkLight: 'light',
            everforestLight: 'light',
            githubDark: 'dark',
            main: 'dark',
            pinkDark: 'dark',
            everforestDark: 'dark',
        });
    });

    // Regression: adding themes must not swap the fixed treemap/sankey/wordcloud
    // palettes; every light theme keeps the light palette and every dark theme
    // keeps the dark one.
    it('keeps the existing treemap palettes per light/dark base', () => {
        const lightTreemap = lightTokens.treemapColors;
        const darkTreemap = darkTokens.treemapColors;
        const byBase = BUILTIN_THEMES.map((theme) => ({
            id: theme.id,
            palette: theme.tokens.treemapColors,
        }));

        expect(byBase).toEqual(
            BUILTIN_THEMES.map((theme) => ({
                id: theme.id,
                palette: theme.tokens.base === 'dark' ? darkTreemap : lightTreemap,
            }))
        );
    });

    // Chart/canvas consumers read tokens through `getThemeTokens`; watching
    // only `data-theme` would leave them on the old palette when switching
    // between two dark themes (the attribute value stays `dark`).
    it('publishes the applied palette to JavaScript consumers', () => {
        applyTheme(everforestDarkTokens, 'dark');

        expect(getThemeTokens()).toBe(everforestDarkTokens);
        applyTheme(catppuccinLatteTokens, 'light');
        expect(getThemeTokens()).toBe(catppuccinLatteTokens);
    });

    it('uses the saved light/dark palette preferences when following the system', () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: jest.fn().mockReturnValue({ matches: true }),
        });

        expect(
            resolveTheme(
                LIGHT_THEME_ID,
                true,
                undefined,
                ROSE_PINE_DAWN_THEME_ID,
                EVERFOREST_DARK_THEME_ID
            )
        ).toMatchObject({
            source: 'system',
            themeId: EVERFOREST_DARK_THEME_ID,
        });
    });

    it('migrates the old themeId into the palette of its own base', () => {
        expect(
            resolveStoredThemeIds({
                themeId: EVERFOREST_DARK_THEME_ID,
                lightThemeId: undefined,
                darkThemeId: undefined,
            })
        ).toEqual({
            lightThemeId: LIGHT_THEME_ID,
            darkThemeId: EVERFOREST_DARK_THEME_ID,
        });
        expect(
            resolveStoredThemeIds({
                themeId: ROSE_PINE_DAWN_THEME_ID,
                lightThemeId: ROSE_PINE_DAWN_THEME_ID,
                darkThemeId: DARK_THEME_ID,
            })
        ).toEqual({
            lightThemeId: ROSE_PINE_DAWN_THEME_ID,
            darkThemeId: DARK_THEME_ID,
        });
    });
});
