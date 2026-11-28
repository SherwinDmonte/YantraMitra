/**
 * Standard success response shape used by every endpoint:
 *   { success: true, message?, data }
 * Errors use: { success: false, message, details? } (see middleware/errorHandler.js)
 */
export function sendSuccess(res, data, { status = 200, message } = {}) {
  const body = { success: true };
  if (message) body.message = message;
  body.data = data;
  return res.status(status).json(body);
}
