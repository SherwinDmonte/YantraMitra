import api from '../lib/api';

export const systemService = {
  /** AI service, Gemini and web-search readiness (the Gemini check is cached for 5 minutes). */
  aiStatus: ({ signal } = {}) => api.get('/system/ai-status', { signal }).then((r) => r.data.data),
};
