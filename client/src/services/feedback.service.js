import api from '../lib/api';

export const feedbackService = {
  /** Create or replace the user's feedback on a report, answer or session. */
  submit: ({ targetType, targetId, type, comment }) =>
    api
      .post('/feedback', { targetType, targetId, type, ...(comment ? { comment } : {}) })
      .then((r) => r.data.data.feedback),
  remove: (id) => api.delete(`/feedback/${id}`).then((r) => r.data.data),
};
