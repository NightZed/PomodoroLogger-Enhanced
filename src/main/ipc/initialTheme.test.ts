import { encodeInitialTheme, parseInitialTheme } from './initialTheme';

describe('initial theme hand-over', () => {
    it('round-trips through a single command line argument', () => {
        const setting = { themeId: 'light', followSystemTheme: false };
        const argument = encodeInitialTheme(setting);

        expect(argument).toBe(
            '--pl-initial-theme=%7B%22themeId%22%3A%22light%22%2C%22followSystemTheme%22%3Afalse%7D'
        );
        expect(parseInitialTheme(['--inspect', argument])).toEqual(setting);
    });

    it('keeps the follow-system flag and a missing theme id', () => {
        expect(
            parseInitialTheme([encodeInitialTheme({ themeId: undefined, followSystemTheme: true })])
        ).toEqual({ themeId: undefined, followSystemTheme: true });
    });

    it('carries the saved light and dark palette preferences', () => {
        const setting = {
            themeId: 'everforest-dark',
            lightThemeId: 'rose-pine-dawn',
            darkThemeId: 'everforest-dark',
            followSystemTheme: false,
        };
        expect(parseInitialTheme([encodeInitialTheme(setting)])).toEqual(setting);
    });

    it('carries the splash background and drops malformed values', () => {
        const setting = {
            themeId: 'everforest-light',
            followSystemTheme: false,
            splashBackground: '#fdf6e3',
        };
        expect(parseInitialTheme([encodeInitialTheme(setting)])).toEqual(setting);

        expect(
            parseInitialTheme([
                encodeInitialTheme({
                    themeId: 'light',
                    followSystemTheme: false,
                    splashBackground: 'red; } body { display: none',
                }),
            ])
        ).toEqual({ themeId: 'light', followSystemTheme: false });
    });

    it('ignores a missing or malformed argument', () => {
        expect(parseInitialTheme([])).toBeUndefined();
        expect(parseInitialTheme(['--pl-initial-theme=%E0%A4%A'])).toBeUndefined();
        expect(parseInitialTheme(['--pl-initial-theme=null'])).toBeUndefined();
        expect(parseInitialTheme(['--pl-initial-theme=%22day%22'])).toBeUndefined();
    });
});
