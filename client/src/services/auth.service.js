import api from '../lib/api';

/** Thin wrappers around the Express auth endpoints. Each returns `data` from the response. */
export const authService = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data.data),
  me: () => api.get('/auth/me').then((r) => r.data.data.user),
  updateProfile: (payload) => api.put('/auth/me', payload).then((r) => r.data.data.user),
  changePassword: (payload) => api.put('/auth/password', payload).then((r) => r.data.data),
};
