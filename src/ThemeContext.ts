import { createContext, useContext } from 'react';
import type { Theme } from './appearance.ts';

/** The active theme, for the few panels whose markup differs between themes. */
export const ThemeContext = createContext<Theme>('darkroom');
export const useTheme = () => useContext(ThemeContext);
