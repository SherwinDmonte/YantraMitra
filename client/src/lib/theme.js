/**
 * Light / dark theme (D47). The preference is 'light', 'dark' or 'system' (follow the OS) and is
 * stored in localStorage. index.html applies it before the first paint; keep the key in sync.
 */
export const THEME_KEY = 'yantramitra.theme';
export const THEME_PREFERENCES = ['light', 'dark', 'system'];

const media = () =>
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

export function readPreference() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return THEME_PREFERENCES.includes(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function savePreference(preference) {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, preference);
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
}

export const systemPrefersDark = () => Boolean(media()?.matches);

export const resolveTheme = (preference) =>
  preference === 'dark' || (preference === 'system' && systemPrefersDark()) ? 'dark' : 'light';

/** Sets the class on <html>; colours fade briefly so the switch is not abrupt. */
export function applyTheme(theme, { animate = false } = {}) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 250);
  }
  root.classList.toggle('dark', theme === 'dark');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#040d1c' : '#f6f7f9');
}

/** Calls back when the OS setting changes; returns an unsubscribe function. */
export function onSystemThemeChange(callback) {
  const m = media();
  if (!m) return () => {};
  const handler = () => callback(m.matches ? 'dark' : 'light');
  m.addEventListener('change', handler);
  return () => m.removeEventListener('change', handler);
}
