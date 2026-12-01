import api from '../lib/api';

export const troubleshootingService = {
  /** Start an analysis. Returns the pending session (the report is produced in the background). */
  create: (payload) => api.post('/troubleshooting', payload).then((r) => r.data.data.session),
  list: (params, { signal } = {}) =>
    api.get('/troubleshooting', { params, signal }).then((r) => r.data.data),
  /** Session with progress; `report` is set once the session is completed. */
  get: (id, { signal } = {}) =>
    api.get(`/troubleshooting/${id}`, { signal }).then((r) => r.data.data),
  /** Analyses started today against the server's DAILY_REPORT_LIMIT (limit 0 = none). */
  usage: ({ signal } = {}) =>
    api.get('/troubleshooting/usage', { signal }).then((r) => r.data.data.usage),
  retry: (id) => api.post(`/troubleshooting/${id}/retry`).then((r) => r.data.data.session),
};

/** Settings > Data management: delete all sessions, reports, chats and feedback. */
export const deleteHistory = (confirm) =>
  api.delete('/troubleshooting', { data: { confirm } }).then((r) => r.data.data);
