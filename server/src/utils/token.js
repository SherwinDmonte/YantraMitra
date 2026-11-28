import jwt from 'jsonwebtoken';

import config from '../config/env.js';

const ALGORITHM = 'HS256';

export function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, config.jwt.secret, {
    algorithm: ALGORITHM,
    expiresIn: config.jwt.expiresIn,
  });
}

/** Throws jsonwebtoken errors (TokenExpiredError / JsonWebTokenError) on failure. */
export function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret, { algorithms: [ALGORITHM] });
}
