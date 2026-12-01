import api from '../lib/api';

/** Follow-up questions are answered synchronously; allow for slow free-tier models. */
const ANSWER_TIMEOUT_MS = 130000;

export const chatService = {
  /** The session's context, its conversation and whether an answer is being generated. */
  conversation: (sessionId, { signal } = {}) =>
    api.get(`/chat/${sessionId}`, { signal }).then((r) => r.data.data),
  /** Ask a question; resolves to { userMessage, assistantMessage } once answered. */
  send: (sessionId, message, { useWebSearch = false } = {}) =>
    api
      .post('/chat', { sessionId, message, useWebSearch }, { timeout: ANSWER_TIMEOUT_MS })
      .then((r) => r.data.data),
  /** Chat answers used today against the server's DAILY_CHAT_LIMIT (limit 0 = none). */
  usage: ({ signal } = {}) => api.get('/chat/usage', { signal }).then((r) => r.data.data.usage),
};
