import mongoose from 'mongoose';

import config from '../config/env.js';
import ApiError from '../utils/ApiError.js';

export function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Convert known error types into a consistent { success:false, message, details } response.
 * Express recognises error handlers by their 4 parameters, so `_next` must stay.
 */
export function errorHandler(err, _req, res, _next) {
  let status = 500;
  let message = 'Internal server error';
  let details;

  if (err instanceof ApiError) {
    status = err.statusCode;
    message = err.message;
    details = err.details;
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409;
    const fields = Object.keys(err.keyValue ?? {}).join(', ');
    message = fields ? `A record with this ${fields} already exists` : 'Duplicate record';
  } else if (err?.name === 'TokenExpiredError') {
    status = 401;
    message = 'Session expired, please log in again';
  } else if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    status = 401;
    message = 'Invalid authentication token';
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON in request body';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  }

  if (status >= 500) console.error('[error]', err);

  const body = { success: false, message };
  if (details) body.details = details;
  if (config.isDev && status >= 500) body.stack = err.stack;
  res.status(status).json(body);
}
