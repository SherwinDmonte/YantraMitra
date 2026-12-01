import rateLimit from 'express-rate-limit';

const limitHandler = (_req, res, _next, options) =>
  res.status(options.statusCode).json({ success: false, message: options.message });

/** Brute-force protection for login/registration: 20 attempts per 15 minutes per IP. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Too many authentication attempts, please try again in 15 minutes',
  handler: limitHandler,
});

/** General API limit: 300 requests per minute per IP (generous for local use). */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: 'Too many requests, please slow down',
  handler: limitHandler,
});

/**
 * Starting an analysis calls Gemini (free tier): 30 new analyses per hour per user.
 * Mount after `protect` so the limit is per account, not per IP.
 */
export const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id}`,
  message: 'Too many analyses started in the last hour, please try again later',
  handler: limitHandler,
});

/** Follow-up questions also call Gemini: 60 per hour per user (after `protect`). */
export const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id}`,
  message: 'Too many questions in the last hour, please try again later',
  handler: limitHandler,
});
