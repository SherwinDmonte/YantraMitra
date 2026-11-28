import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { verifyToken } from '../utils/token.js';

/**
 * Require a valid "Authorization: Bearer <JWT>" header.
 * On success, the authenticated user document is available as req.user.
 */
export async function protect(req, _res, next) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw ApiError.unauthorized('Authentication required');
  }

  const payload = verifyToken(token); // throws 401-mapped JWT errors

  const user = await User.findById(payload.sub).select('+passwordChangedAt');
  if (!user) throw ApiError.unauthorized('The account for this token no longer exists');
  if (user.changedPasswordAfter(payload.iat)) {
    throw ApiError.unauthorized('Password was changed recently, please log in again');
  }

  req.user = user;
  next();
}

/** Restrict a route to specific roles. Use after `protect`. */
export function restrictTo(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) throw ApiError.forbidden();
    next();
  };
}
