import api from '../lib/api';

/** Pull the file name out of a Content-Disposition header. */
function fileName(disposition, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(disposition ?? '');
  return match?.[1] ?? fallback;
}

export const reportService = {
  list: (params, { signal } = {}) =>
    api.get('/reports', { params, signal }).then((r) => r.data.data),
  /** { report, session, feedback } */
  get: (id, { signal } = {}) => api.get(`/reports/${id}`, { signal }).then((r) => r.data.data),
  /**
   * Download the PDF with the user's token (a plain link could not send it) and hand it
   * to the browser as a file.
   */
  async downloadPdf(id) {
    let res;
    try {
      res = await api.get(`/reports/${id}/pdf`, { responseType: 'blob', timeout: 60000 });
    } catch (err) {
      // Error bodies arrive as a Blob too; turn them back into JSON so the message shows.
      const body = err.response?.data;
      if (body instanceof Blob) {
        try {
          err.response.data = JSON.parse(await body.text());
        } catch {
          /* not JSON: keep the generic error */
        }
      }
      throw err;
    }
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(res.headers['content-disposition'], 'yantramitra-report.pdf');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return a.download;
  },
};
