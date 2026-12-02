import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { startTestApp } from './helpers/app.js';

let t;
before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

describe('registration', () => {
  test('creates an account and returns a token, never the password hash', async () => {
    const res = await t.api
      .post('/api/auth/register')
      .send({ name: 'Asha Rao', email: 'Asha@Plant.dev', password: 'Passw0rd123' })
      .expect(201);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.email, 'asha@plant.dev'); // normalised
    assert.equal(res.body.data.user.passwordHash, undefined);
    assert.equal(res.body.data.user.preferences.defaultWebSearch, true);
  });

  test('rejects a duplicate email', async () => {
    const res = await t.api
      .post('/api/auth/register')
      .send({ name: 'Asha Again', email: 'asha@plant.dev', password: 'Passw0rd123' });
    assert.equal(res.status, 409);
  });

  test('validates fields and password rules', async () => {
    const res = await t.api
      .post('/api/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: 'short' })
      .expect(400);
    const fields = res.body.details.map((d) => d.field);
    for (const f of ['name', 'email', 'password']) assert.ok(fields.includes(f), f);
  });

  test('ignores a role sent at registration (no privilege escalation)', async () => {
    const res = await t.api
      .post('/api/auth/register')
      .send({ name: 'Eve', email: 'eve@test.dev', password: 'Passw0rd123', role: 'admin' })
      .expect(201);
    assert.equal(res.body.data.user.role, 'user');
    const stored = await t.models.User.findOne({ email: 'eve@test.dev' });
    assert.equal(stored.role, 'user');
  });
});

describe('login and session', () => {
  test('logs in with the right password only', async () => {
    await t.api
      .post('/api/auth/login')
      .send({ email: 'asha@plant.dev', password: 'wrong-pass1' })
      .expect(401);
    const ok = await t.api
      .post('/api/auth/login')
      .send({ email: 'ASHA@plant.dev', password: 'Passw0rd123' })
      .expect(200);
    assert.ok(ok.body.data.token);
  });

  test('unknown email gives the same 401 (no account enumeration)', async () => {
    const res = await t.api
      .post('/api/auth/login')
      .send({ email: 'nobody@plant.dev', password: 'Passw0rd123' })
      .expect(401);
    assert.match(res.body.message, /invalid/i);
  });

  test('/me needs a valid token', async () => {
    await t.api.get('/api/auth/me').expect(401);
    await t.api.get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
    const { auth, user } = await t.register('Me Test');
    const res = await t.api.get('/api/auth/me').set(auth).expect(200);
    assert.equal(res.body.data.user.id, user.id);
  });
});

describe('profile and password', () => {
  test('updates profile and preferences, not email or role', async () => {
    const { auth } = await t.register('Profile User');
    const res = await t.api
      .put('/api/auth/me')
      .set(auth)
      .send({ jobTitle: 'Engineer', preferences: { defaultWebSearch: false } })
      .expect(200);
    assert.equal(res.body.data.user.jobTitle, 'Engineer');
    assert.equal(res.body.data.user.preferences.defaultWebSearch, false);
    await t.api.put('/api/auth/me').set(auth).send({ email: 'x@y.dev' }).expect(400);
    await t.api.put('/api/auth/me').set(auth).send({ role: 'admin' }).expect(400);
    await t.api.put('/api/auth/me').set(auth).send({}).expect(400);
  });

  test('changing the password revokes older tokens and issues a new one', async () => {
    const { auth } = await t.register('Password User');
    await new Promise((r) => setTimeout(r, 1100)); // tokens are second-precision
    await t.api
      .put('/api/auth/password')
      .set(auth)
      .send({ currentPassword: 'wrong-pass1', newPassword: 'NewPassw0rd9' })
      .expect(400);
    const res = await t.api
      .put('/api/auth/password')
      .set(auth)
      .send({ currentPassword: 'Passw0rd123', newPassword: 'NewPassw0rd9' })
      .expect(200);
    await t.api.get('/api/auth/me').set(auth).expect(401); // old token revoked
    await t.api
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.data.token}`)
      .expect(200);
  });
});

describe('brute-force protection', () => {
  test('auth endpoints are rate limited per IP', async () => {
    let status = 0;
    for (let i = 0; i < 25 && status !== 429; i += 1) {
      ({ status } = await t.api
        .post('/api/auth/login')
        .send({ email: 'asha@plant.dev', password: 'wrong-pass1' }));
    }
    assert.equal(status, 429);
  });
});
