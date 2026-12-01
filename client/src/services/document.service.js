import api from '../lib/api';

export const documentService = {
  list: (params, { signal } = {}) =>
    api.get('/documents', { params, signal }).then((r) => r.data.data),
  stats: ({ signal } = {}) => api.get('/documents/stats', { signal }).then((r) => r.data.data),
  get: (id, { signal } = {}) => api.get(`/documents/${id}`, { signal }).then((r) => r.data.data),
  remove: (id) => api.delete(`/documents/${id}`).then((r) => r.data.data),
  reindex: (id) => api.post(`/documents/${id}/reindex`).then((r) => r.data.data),

  /** Upload a PDF with metadata. `onProgress` receives 0–100. */
  upload: (file, metadata, { onProgress, signal } = {}) => {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(metadata)) {
      if (value != null && value !== '') form.append(key, value);
    }
    return api
      .post('/documents/upload', form, {
        signal,
        timeout: 0, // large files on slow disks: no client-side timeout
        // Must override the instance's JSON default: with "application/json" Axios would
        // serialise the FormData to JSON and the file would never be sent. For multipart,
        // Axios lets the browser set the header itself so the boundary is included.
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
      })
      .then((r) => r.data);
  },
};

/** Settings > Data management: delete every document (confirm must be "DELETE"). */
export const deleteAllDocuments = (confirm) =>
  api.delete('/documents', { data: { confirm } }).then((r) => r.data.data);
