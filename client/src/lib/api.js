import axios from 'axios';

import { tokenStorage } from './tokenStorage';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

/** Shared Axios instance for every call to the Express API. */
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Attach the JWT to every request.
api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Listeners notified when an authenticated request is rejected with 401
 * (expired / revoked token). AuthContext subscribes to log the user out.
 */
const unauthorizedListeners = new Set();
export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const sentToken = Boolean(error.config?.headers?.Authorization);
    // A 401 on login (no token sent) is just "wrong password", not a session expiry.
    if (error.response?.status === 401 && sentToken) {
      unauthorizedListeners.forEach((listener) => listener(error));
    }
    return Promise.reject(error);
  },
);

/**
 * Normalise any Axios error into { message, fieldErrors, status }.
 * fieldErrors maps field name → message, from the server's `details` array.
 */
export function parseApiError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error?.response) {
    return {
      status: 0,
      message:
        error?.code === 'ECONNABORTED'
          ? 'The server took too long to respond.'
          : 'Cannot reach the server. Is the backend running on port 5000?',
      fieldErrors: {},
    };
  }
  const { status, data } = error.response;
  const fieldErrors = {};
  for (const detail of data?.details ?? []) {
    if (detail.field && !fieldErrors[detail.field]) fieldErrors[detail.field] = detail.message;
  }
  return { status, message: data?.message || fallback, fieldErrors };
}

export default api;
