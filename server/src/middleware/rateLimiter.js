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
