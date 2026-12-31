import React, { createContext, PropsWithChildren, useContext, useMemo } from 'react';
import type { ThemeBase } from '../../../theme/tokens';
import { createLabelPalette, LabelPaletteStyle } from './labelPalette';

/** Resolves the pill style for one label colour. Memoised per surface. */
export type LabelStyleResolver = (color: string) => LabelPaletteStyle;

// Light surface fallback, so a component rendered without the provider (a
// unit test, an isolated story) still gets readable pills instead of throwing.
const defaultResolver = createLabelPalette('#ffffff');

const LabelPaletteContext = createContext<LabelStyleResolver>(defaultResolver);

export interface CardTheme {
    /** Elevated card surface (`tokens.bgElevated`). */
    surface: string;
    /** Theme base; selects the hover wash direction for tinted cards. */
    base: ThemeBase;
    /** Selected picker surface (`tokens.accent`). */
    accent: string;
}

const defaultCardTheme: CardTheme = { surface: '#ffffff', base: 'light', accent: '#218358' };

const CardThemeContext = createContext<CardTheme>(defaultCardTheme);

/**
 * Paints every kanban label pill against the current elevated surface. Mounted
 * once around the tree (Application); the surface string is the only thing that
 * changes on a theme switch, so the resolver is rebuilt then and never per card.
 * The same provider carries the card surface tokens so cards read them from
 * context instead of subscribing to the theme store one by one.
 */
export const LabelPaletteProvider = ({
    surface,
    base = 'light',
    accent = defaultCardTheme.accent,
    children,
}: PropsWithChildren<{ surface: string; base?: ThemeBase; accent?: string }>) => {
    const resolver = useMemo(() => createLabelPalette(surface), [surface]);
    const cardTheme = useMemo<CardTheme>(
        () => ({ surface, base, accent }),
        [surface, base, accent]
    );
    return (
        <CardThemeContext.Provider value={cardTheme}>
            <LabelPaletteContext.Provider value={resolver}>{children}</LabelPaletteContext.Provider>
        </CardThemeContext.Provider>
    );
};

export const useLabelStyle = (): LabelStyleResolver => useContext(LabelPaletteContext);
export const useCardTheme = (): CardTheme => useContext(CardThemeContext);
