import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import jwt from 'jsonwebtoken';

import { startTestApp } from './helpers/app.js';

let t;
let a;
const ID = '0123456789abcdef01234567';

before(async () => {
  t = await startTestApp();
  a = await t.register('Security User');
});
after(() => t.stop());

// Every route except register, login and health (12.3.2: authorisation audit).
const PROTECTED = [
  ['get', '/api/auth/me'],
  ['put', '/api/auth/me'],
  ['put', '/api/auth/password'],
  ['get', '/api/dashboard/stats'],
  ['get', '/api/system/ai-status'],
  ['get', '/api/machines'],
  ['post', '/api/machines'],
  ['get', `/api/machines/${ID}`],
  ['put', `/api/machines/${ID}`],
  ['delete', `/api/machines/${ID}`],
  ['post', '/api/documents/upload'],
  ['get', '/api/documents'],
  ['get', '/api/documents/stats'],
  ['delete', '/api/documents'],
  ['get', `/api/documents/${ID}`],
  ['delete', `/api/documents/${ID}`],
  ['post', `/api/documents/${ID}/reindex`],
  ['get', '/api/troubleshooting'],
  ['post', '/api/troubleshooting'],
  ['delete', '/api/troubleshooting'],
  ['get', '/api/troubleshooting/usage'],
  ['get', `/api/troubleshooting/${ID}`],
  ['post', `/api/troubleshooting/${ID}/retry`],
  ['post', '/api/chat'],
  ['get', '/api/chat/usage'],
  ['get', `/api/chat/${ID}`],
  ['get', '/api/reports'],
  ['get', `/api/reports/${ID}`],
  ['get', `/api/reports/${ID}/pdf`],
  ['post', '/api/feedback'],
  ['delete', `/api/feedback/${ID}`],
];

describe('authentication on every endpoint', () => {
  test('every protected endpoint answers 401 without a token', async () => {
    for (const [method, url] of PROTECTED) {
      const res = await t.api[method](url).send({});
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} -> ${res.status}`);
    }
  });

  test('forged, expired and deleted-user tokens are rejected', async () => {
    const forged = jwt.sign({ sub: a.user.id }, 'not-the-server-secret-0123456789abcdef');
    const expired = jwt.sign({ sub: a.user.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: a.user.id }),
    ).toString('base64url')}.`;
    for (const token of [forged, expired, none]) {
      await t.api.get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    }
    const ghost = await t.register('Ghost');
    await t.models.User.deleteOne({ _id: ghost.user.id });
    await t.api.get('/api/auth/me').set(ghost.auth).expect(401);
  });

  test('internal routes need the internal key, not a user token', async () => {
    for (const url of [
      `/api/internal/documents/${ID}/status`,
      `/api/internal/troubleshooting/${ID}/progress`,
    ]) {
      await t.api.post(url).send({}).expect(401);
      await t.api.post(url).set(a.auth).send({}).expect(401);
    }
  });
});

describe('input handling (12.3.1)', () => {
  test('operator injection in login is rejected by validation', async () => {
    await t.api
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } })
      .expect(400);
  });

  test('regex characters in search are escaped (no ReDoS / error)', async () => {
    for (const q of ['.*(', '(a+)+$', '[', '\\']) {
      const res = await t.api.get('/api/machines').query({ search: q }).set(a.auth);
      assert.equal(res.status, 200, q);
    }
  });

  test('operator syntax in query strings never reaches MongoDB', async () => {
    // Express 5's simple query parser keeps "status[$ne]" as a plain (unknown) key, which
    // validation drops, so no { $ne: ... } object can be built from a URL.
    await t.models.TroubleshootingSession.create({
      owner: (await t.register('Neighbour')).user.id,
      machineSnapshot: { category: 'pump', manufacturer: 'A', model: 'B' },
      problemDescription: 'someone else',
      status: 'completed',
    });
    const res = await t.api.get('/api/troubleshooting?status[$ne]=x').set(a.auth).expect(200);
    assert.equal(res.body.data.pagination.total, 0); // still only the user's own sessions
    assert.equal(typeof t.app.get('query parser'), 'string'); // not the extended parser
  });

  test('malformed and oversized JSON bodies', async () => {
    const bad = await t.api
      .post('/api/machines')
      .set(a.auth)
      .set('Content-Type', 'application/json')
      .send('{"category": ');
    assert.equal(bad.status, 400);
    assert.match(bad.body.message, /Malformed JSON/);
    const huge = await t.api
      .post('/api/machines')
      .set(a.auth)
      .send({ notes: 'x'.repeat(1.2 * 1024 * 1024) });
    assert.equal(huge.status, 413);
  });

  test('uploads: only PDFs, stored under a random name', async () => {
    const exe = await t.api
      .post('/api/documents/upload')
      .set(a.auth)
      .attach('file', Buffer.from('MZ fake exe'), {
        filename: 'setup.exe',
        contentType: 'application/octet-stream',
      });
    assert.equal(exe.status, 400);
    const renamed = await t.api
      .post('/api/documents/upload')
      .set(a.auth)
      .attach('file', Buffer.from('MZ fake exe'), {
        filename: 'manual.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(renamed.status, 400); // .pdf name but no %PDF- signature
    const sneaky = await t.api
      .post('/api/documents/upload')
      .set(a.auth)
      .attach('file', Buffer.from(['%PDF-1.4', '%%EOF', ''].join(String.fromCharCode(10))), {
        filename: '../../../evil.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const stored = await t.models.Document.findById(sneaky.body.data.document.id);
    assert.ok(stored.storagePath.startsWith(t.uploads)); // client name never used on disk
    assert.match(stored.storagePath, /\d+-[0-9a-f-]{36}\.pdf$/);
  });

  test('unknown routes give a JSON 404 without stack traces', async () => {
    const res = await t.api.get('/api/nope').expect(404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.stack, undefined);
  });
});

describe('HTTP hardening', () => {
  test('security headers are set and the framework is not advertised', async () => {
    const res = await t.api.get('/api/health');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['content-security-policy']);
    assert.ok(res.headers['strict-transport-security']);
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  test('CORS only allows the configured client origin', async () => {
    const ok = await t.api.get('/api/health').set('Origin', 'http://localhost:5173');
    assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:5173');
    const evil = await t.api.get('/api/health').set('Origin', 'https://evil.example');
    assert.notEqual(evil.headers['access-control-allow-origin'], 'https://evil.example');
  });

  test('passwords are stored as bcrypt hashes and never returned', async () => {
    const stored = await t.models.User.findById(a.user.id).select('+passwordHash');
    assert.match(stored.passwordHash, /^\$2[aby]\$10\$/);
    const me = await t.api.get('/api/auth/me').set(a.auth).expect(200);
    assert.equal(JSON.stringify(me.body).includes('passwordHash'), false);
  });
});
