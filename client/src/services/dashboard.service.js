import api from '../lib/api';

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const dashboardService = {
  stats: ({ days = 30 } = {}, { signal } = {}) =>
    api
      .get('/dashboard/stats', { params: { days, tz: browserTimeZone() }, signal })
      .then((r) => r.data.data),
};
