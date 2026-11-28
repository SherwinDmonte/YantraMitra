/**
 * End-to-end verification of the authentication flow against the real database.
 *
 * Starts the app in-process on a random port, runs every scenario, then deletes
 * the temporary test user, so no data is left behind.
 *
 * Usage (from server/):  npm run verify:auth
 */
import jwt from 'jsonwebtoken';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import config from '../src/config/env.js';
import { Machine, User } from '../src/models/index.js';

const email = `verify-${Date.now()}@yantramitra.test`;
const password = 'Passw0rd123';
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}

async function main() {
  await connectDB();
  await Promise.all([User.syncIndexes(), Machine.syncIndexes()]);

  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const call = async (method, path, { body, token } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    console.log('\nHealth');
    let r = await call('GET', '/health');
    check(
      'GET /health reports database connected',
      r.status === 200 && r.body.database === 'connected',
    );

    console.log('\nRegister');
    r = await call('POST', '/auth/register', {
      body: { name: 'Verify User', email: 'bad', password: 'short' },
    });
    check(
      'invalid input rejected with 400 + field details',
      r.status === 400 && r.body.details?.length >= 2,
    );

    r = await call('POST', '/auth/register', { body: { name: 'Verify User', email, password } });
    check(
      'valid registration returns 201 + token',
      r.status === 201 && typeof r.body.data?.token === 'string',
    );
    check(
      'password hash never returned',
      r.body.data?.user && !('passwordHash' in r.body.data.user),
    );

    r = await call('POST', '/auth/register', { body: { name: 'Verify User', email, password } });
    check('duplicate email rejected with 409', r.status === 409);

    const stored = await User.findOne({ email }).select('+passwordHash');
    check('password stored as bcrypt hash', stored?.passwordHash?.startsWith('$2b$'));

    console.log('\nLogin');
    r = await call('POST', '/auth/login', { body: { email, password: 'WrongPass999' } });
    check('wrong password rejected with 401', r.status === 401);
    r = await call('POST', '/auth/login', { body: { email: 'nobody@yantramitra.test', password } });
    check(
      'unknown email rejected with 401 (same message)',
      r.status === 401 && r.body.message === 'Invalid email or password',
    );
    r = await call('POST', '/auth/login', { body: { email: email.toUpperCase(), password } });
    check('login succeeds (email case-insensitive)', r.status === 200);
    const token = r.body.data?.token;

    console.log('\nProtected routes');
    r = await call('GET', '/auth/me');
    check('no token -> 401', r.status === 401);
    r = await call('GET', '/auth/me', { token: 'not.a.jwt' });
    check('malformed token -> 401', r.status === 401);
    const forged = jwt.sign(
      { sub: stored._id.toString() },
      'a-different-secret-that-is-long-enough!!',
    );
    r = await call('GET', '/auth/me', { token: forged });
    check('token signed with wrong secret -> 401', r.status === 401);
    const expired = jwt.sign({ sub: stored._id.toString() }, config.jwt.secret, { expiresIn: -10 });
    r = await call('GET', '/auth/me', { token: expired });
    check(
      'expired token -> 401 "Session expired"',
      r.status === 401 && /expired/i.test(r.body.message),
    );
    r = await call('GET', '/auth/me', { token });
    check('valid token -> 200 with user', r.status === 200 && r.body.data?.user?.email === email);

    console.log('\nProfile');
    r = await call('PUT', '/auth/me', { token, body: { role: 'admin' } });
    check('cannot escalate role via profile update (400)', r.status === 400);
    r = await call('PUT', '/auth/me', {
      token,
      body: { jobTitle: 'Senior Engineer', preferences: { preferredCategories: ['pump'] } },
    });
    check(
      'profile update saved',
      r.status === 200 &&
        r.body.data.user.jobTitle === 'Senior Engineer' &&
        r.body.data.user.preferences.preferredCategories[0] === 'pump' &&
        r.body.data.user.preferences.defaultWebSearch === true,
    );

    console.log('\nChange password');
    r = await call('PUT', '/auth/password', {
      token,
      body: { currentPassword: 'WrongPass999', newPassword: 'NewPassw0rd456' },
    });
    check('wrong current password rejected (400)', r.status === 400);
    // Wait so the old token's iat is clearly earlier than passwordChangedAt.
    await new Promise((resolve) => setTimeout(resolve, 2100));
    r = await call('PUT', '/auth/password', {
      token,
      body: { currentPassword: password, newPassword: 'NewPassw0rd456' },
    });
    check(
      'password changed (200) with new token',
      r.status === 200 && typeof r.body.data?.token === 'string',
    );
    const newToken = r.body.data?.token;
    r = await call('GET', '/auth/me', { token });
    check('old token revoked after password change (401)', r.status === 401);
    r = await call('GET', '/auth/me', { token: newToken });
    check('new token works (200)', r.status === 200);
    r = await call('POST', '/auth/login', { body: { email, password: 'NewPassw0rd456' } });
    check('login with new password works', r.status === 200);

    console.log('\nErrors');
    r = await call('GET', '/does-not-exist');
    check('unknown route -> 404 JSON', r.status === 404 && r.body.success === false);
  } finally {
    await User.deleteOne({ email });
    console.log('\n  (temporary test user deleted)');
    server.close();
    await disconnectDB();
  }

  console.log(failures === 0 ? '\nALL AUTH CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await User.deleteOne({ email }).catch(() => {});
  process.exit(1);
});
