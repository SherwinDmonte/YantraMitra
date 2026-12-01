import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

const INTERNAL_KEY_HEADER = 'X-Internal-API-Key';
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Error raised when the AI service fails. Extends ApiError so the global error
 * handler turns it into a clean HTTP response for the browser.
 */
export class AiServiceError extends ApiError {
  constructor(statusCode, message, { code, upstreamStatus, details } = {}) {
    super(statusCode, message, details);
    this.name = 'AiServiceError';
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

/** Map an AI-service error response onto the status the browser should see. */
function mapUpstreamError(status, body) {
  const error = body?.error ?? {};
  const message = error.message || `AI service responded with ${status}`;
  const opts = { code: error.code, upstreamStatus: status };

  switch (status) {
    case 401:
      // Our own key was rejected: a configuration problem, not the user's fault.
      return new AiServiceError(
        502,
        'AI service rejected the internal API key. Check that INTERNAL_API_KEY matches in server/.env and ai-service/.env.',
        opts,
      );
    case 404:
      return new AiServiceError(404, message, opts);
    case 413:
      return new AiServiceError(413, message, opts);
    case 422:
      // The request we built did not match the contract: a bug on our side.
      return new AiServiceError(502, 'Invalid request sent to the AI service', {
        ...opts,
        details: error.details,
      });
    case 429:
      // Gemini's daily quota is used up: pass it through so the user sees why.
      return new AiServiceError(429, message, opts);
    case 501:
      return new AiServiceError(501, message, opts);
    case 503:
    case 504:
      return new AiServiceError(503, message, opts);
    default:
      return new AiServiceError(502, message, opts);
  }
}

/**
 * Create a client for the Python AI service.
 *
 * - Sends the shared internal API key and a request id on every call.
 * - Times out (default AI_SERVICE_TIMEOUT_MS) so a hung request never blocks forever.
 * - Retries network failures and 502/503/504 with back-off — only for idempotent
 *   requests (GET/DELETE) or when `retry: true` is passed explicitly.
 */
export function createAiClient({
  baseUrl = config.aiService.url,
  apiKey = config.aiService.internalApiKey,
  timeoutMs = config.aiService.timeoutMs,
  maxRetries = 2,
  retryDelayMs = 500,
} = {}) {
  async function request(
    method,
    path,
    { body, query, timeout = timeoutMs, retry, requestId } = {},
  ) {
    const url = new URL(baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {}))
      if (v != null) url.searchParams.set(k, String(v));

    const canRetry = retry ?? ['GET', 'DELETE'].includes(method);
    const attempts = canRetry ? maxRetries + 1 : 1;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let response;
      try {
        response = await fetch(url, {
          method,
          headers: {
            [INTERNAL_KEY_HEADER]: apiKey,
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(requestId ? { 'X-Request-ID': requestId } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeout),
        });
      } catch (err) {
        const timedOut = err?.name === 'TimeoutError';
        if (!timedOut && attempt < attempts) {
          await sleep(retryDelayMs * attempt);
          continue;
        }
        throw timedOut
          ? new AiServiceError(
              504,
              `The AI service did not respond within ${Math.round(timeout / 1000)}s`,
              { code: 'ai_timeout' },
            )
          : new AiServiceError(
              503,
              'The AI service is not reachable. Make sure it is running on ' + baseUrl,
              { code: 'ai_unreachable' },
            );
      }

      const data = await response.json().catch(() => null);
      if (response.ok) return data;

      if (RETRYABLE_STATUS.has(response.status) && attempt < attempts) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
      throw mapUpstreamError(response.status, data);
    }
    throw new AiServiceError(502, 'AI service request failed'); // unreachable
  }

  return {
    request,
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    delete: (path, opts) => request('DELETE', path, opts),

    /** Public liveness check (short timeout, no retries); never throws. */
    async health({ timeout = 2000 } = {}) {
      try {
        const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(timeout) });
        const data = await res.json().catch(() => null);
        return {
          reachable: res.ok,
          status: data?.status ?? 'unknown',
          components: data?.components,
        };
      } catch {
        return { reachable: false, status: 'unreachable' };
      }
    },

    /** Authenticated status incl. Gemini connectivity. */
    status: ({ refresh = false } = {}) =>
      request('GET', '/internal/status', { query: { refresh }, timeout: 15000 }),
  };
}

/** Shared default client. */
const aiClient = createAiClient();
export default aiClient;
