import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { sendSuccess } from '../utils/response.js';
import { signToken } from '../utils/token.js';

const authPayload = (user) => ({ token: signToken(user._id), user });

/** POST /api/auth/register */
export async function register(req, res) {
  const { name, email, password, jobTitle, organization } = req.body;

  if (await User.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const user = new User({ name, email, jobTitle, organization });
  await user.setPassword(password);
  user.lastLoginAt = new Date();
  await user.save();

  return sendSuccess(res, authPayload(user), { status: 201, message: 'Account created' });
}

/** POST /api/auth/login */
export async function login(req, res) {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message for unknown email and wrong password (do not reveal which).
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save();

  return sendSuccess(res, authPayload(user), { message: 'Logged in' });
}

/** GET /api/auth/me */
export async function getMe(req, res) {
  return sendSuccess(res, { user: req.user });
}

/** PUT /api/auth/me — update profile fields (not email, role or password). */
export async function updateMe(req, res) {
  const { preferences, ...fields } = req.body;
  const user = req.user;

  Object.assign(user, fields);
  if (preferences) {
    user.preferences = { ...user.preferences.toObject(), ...preferences };
  }
  await user.save();

  return sendSuccess(res, { user }, { message: 'Profile updated' });
}

/** PUT /api/auth/password — change password; previously issued tokens stop working. */
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.comparePassword(currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect', [
      { field: 'currentPassword', message: 'Current password is incorrect' },
    ]);
  }

  await user.setPassword(newPassword);
  // Tokens issued in an earlier second are rejected (JWT iat has second precision and
  // changedPasswordAfter compares whole seconds), so the token issued below stays valid.
  user.passwordChangedAt = new Date();
  await user.save();

  return sendSuccess(res, authPayload(user), { message: 'Password changed' });
}
