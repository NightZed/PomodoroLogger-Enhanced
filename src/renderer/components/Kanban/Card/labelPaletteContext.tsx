import React, { createContext, PropsWithChildren, useContext, useMemo } from 'react';
import { createLabelPalette, LabelPaletteStyle } from './labelPalette';

/** Resolves the pill style for one label colour. Memoised per surface. */
export type LabelStyleResolver = (color: string) => LabelPaletteStyle;

// Light surface fallback, so a component rendered without the provider (a
// unit test, an isolated story) still gets readable pills instead of throwing.
const defaultResolver = createLabelPalette('#ffffff');

const LabelPaletteContext = createContext<LabelStyleResolver>(defaultResolver);

/**
 * Paints every kanban label pill against the current elevated surface. Mounted
 * once around the tree (Application); the surface string is the only thing that
 * changes on a theme switch, so the resolver is rebuilt then and never per card.
 */
export const LabelPaletteProvider = ({
    surface,
    children,
}: PropsWithChildren<{ surface: string }>) => {
    const resolver = useMemo(() => createLabelPalette(surface), [surface]);
    return <LabelPaletteContext.Provider value={resolver}>{children}</LabelPaletteContext.Provider>;
};

export const useLabelStyle = (): LabelStyleResolver => useContext(LabelPaletteContext);
