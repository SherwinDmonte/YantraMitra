import api from '../lib/api';

export const machineService = {
  list: (params, { signal } = {}) =>
    api.get('/machines', { params, signal }).then((r) => r.data.data),
  get: (id, { signal } = {}) => api.get(`/machines/${id}`, { signal }).then((r) => r.data.data),
  create: (payload) => api.post('/machines', payload).then((r) => r.data.data.machine),
  update: (id, payload) => api.put(`/machines/${id}`, payload).then((r) => r.data.data.machine),
  remove: (id) => api.delete(`/machines/${id}`).then((r) => r.data.data),
};
