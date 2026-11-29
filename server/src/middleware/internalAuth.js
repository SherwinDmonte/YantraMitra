import crypto from 'node:crypto';

import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

const expected = Buffer.from(config.aiService.internalApiKey);

/**
 * Protect routes that only the Python AI service may call (e.g. status callbacks).
 * Constant-time comparison of the shared X-Internal-API-Key header.
 */
export function requireInternalKey(req, _res, next) {
  const provided = Buffer.from(req.get('X-Internal-API-Key') ?? '');
  const ok = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  if (!ok) throw ApiError.unauthorized('Missing or invalid internal API key');
  next();
}
