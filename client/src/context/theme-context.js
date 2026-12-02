import { createContext } from 'react';

// Kept separate from ThemeProvider so React Fast Refresh works (one component per file).
export const ThemeContext = createContext(null);
