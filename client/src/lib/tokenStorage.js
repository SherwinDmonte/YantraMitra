/**
 * JWT persistence.
 *
 * The token is kept in localStorage so a page refresh keeps the user signed in.
 * Trade-off: localStorage is readable by any script on the page, so the app must
 * never render untrusted HTML. This is acceptable for a locally-run project;
 * an httpOnly cookie would be the choice for a public deployment.
 */
const KEY = 'yantramitra.token';

export const tokenStorage = {
  get: () => localStorage.getItem(KEY),
  set: (token) => localStorage.setItem(KEY, token),
  clear: () => localStorage.removeItem(KEY),
};
