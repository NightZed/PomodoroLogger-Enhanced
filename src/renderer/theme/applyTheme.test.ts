import {
    applyTheme,
    findThemeDefinition,
    resolveTheme,
    systemPrefersDark,
    toCssVariables,
} from './applyTheme';
import {
    BUILTIN_THEMES,
    DARK_THEME_ID,
    LIGHT_THEME_ID,
    normalizeThemeId,
    ThemeDefinition,
} from './tokens';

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
        jest.restoreAllMocks();
    });

    it('exposes the flat css variable map', () => {
        const vars = toCssVariables(BUILTIN_THEMES[0].tokens);

        expect(vars['--pl-bg']).toBe(BUILTIN_THEMES[0].tokens.bg);
        expect(vars['--pl-text']).toBe(BUILTIN_THEMES[0].tokens.text);
        expect(vars['--pl-primary']).toBe(BUILTIN_THEMES[0].tokens.primary);
        expect(Object.keys(vars)).toHaveLength(11);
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
    // `night`; they must still resolve to the same built-in theme instead of
    // falling back to the default.
    it('maps legacy day/night theme ids to the current ids', () => {
        expect(normalizeThemeId('day')).toBe(LIGHT_THEME_ID);
        expect(normalizeThemeId('night')).toBe(DARK_THEME_ID);
        expect(normalizeThemeId('custom')).toBe('custom');

        expect(resolveTheme('night', false)).toMatchObject({
            source: 'dark',
            themeId: DARK_THEME_ID,
        });
        expect(findThemeDefinition('day')).toBe(
            BUILTIN_THEMES.find((theme) => theme.id === LIGHT_THEME_ID)
        );
    });
});
