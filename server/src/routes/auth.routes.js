import { Router } from 'express';

import {
  changePassword,
  getMe,
  login,
  register,
  updateMe,
} from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import validate from '../middleware/validate.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/auth.validators.js';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), register);
router.post('/login', authLimiter, validate({ body: loginSchema }), login);

router.get('/me', protect, getMe);
router.put('/me', protect, validate({ body: updateProfileSchema }), updateMe);
router.put(
  '/password',
  protect,
  authLimiter,
  validate({ body: changePasswordSchema }),
  changePassword,
);

// Logout: JWTs are stateless, so the client logs out by discarding its token.
// Tokens expire after JWT_EXPIRES_IN, and changing the password revokes all older tokens.

export default router;
