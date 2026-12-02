import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  applyTheme,
  onSystemThemeChange,
  readPreference,
  resolveTheme,
  savePreference,
} from '../lib/theme';
import { ThemeContext } from './theme-context';

/**
 * Light / dark theme (D47).
 * - preference: 'light' | 'dark' | 'system' (the user's choice, stored in the browser)
 * - theme:      'light' | 'dark' (what is shown now)
 */
export function ThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readPreference);
  const [theme, setTheme] = useState(() => resolveTheme(readPreference()));

  // Follow the operating system while the preference is "system".
  useEffect(() => {
    if (preference !== 'system') return undefined;
    return onSystemThemeChange((next) => {
      setTheme(next);
      applyTheme(next, { animate: true });
    });
  }, [preference]);

  const setPreference = useCallback((next) => {
    savePreference(next);
    setPreferenceState(next);
    const resolved = resolveTheme(next);
    setTheme(resolved);
    applyTheme(resolved, { animate: true });
  }, []);

  const toggle = useCallback(
    () => setPreference(theme === 'dark' ? 'light' : 'dark'),
    [setPreference, theme],
  );

  const value = useMemo(
    () => ({ preference, theme, setPreference, toggle }),
    [preference, theme, setPreference, toggle],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
