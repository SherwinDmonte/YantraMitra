import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

import { INTERNAL_KEY, startFakeAi } from './fakeAi.js';

/**
 * Start an isolated backend for one test file: an in-memory MongoDB, a fake AI
 * service and a temporary upload folder. The environment is set *before* the app is
 * imported (config is read at import time; dotenv never overrides variables that are
 * already set), so nothing in server/.env - the real database, keys or AI URL - is used.
 */
export async function startTestApp(extraEnv = {}) {
  const mongo = await MongoMemoryServer.create();
  const ai = await startFakeAi();
  const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'yantramitra-test-uploads-'));

  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongo.getUri(),
    MONGODB_DB_NAME: 'yantramitra_test',
    JWT_SECRET: 'test-jwt-secret-0123456789abcdef-0123456789',
    JWT_EXPIRES_IN: '1h',
    BCRYPT_SALT_ROUNDS: '10',
    AI_SERVICE_URL: ai.url,
    INTERNAL_API_KEY: INTERNAL_KEY,
    UPLOAD_DIR: uploads,
    MAX_UPLOAD_MB: '25',
    DAILY_REPORT_LIMIT: '0',
    DAILY_CHAT_LIMIT: '0',
    REPORT_TIMEOUT_MS: '20000',
    CHAT_TIMEOUT_MS: '20000',
    AI_SERVICE_TIMEOUT_MS: '5000',
    ...extraEnv,
  });
  // Safety net: tests must never run against a real database.
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\//.test(process.env.MONGODB_URI)) {
    throw new Error('Refusing to run tests against a non-local database');
  }

  const { default: app } = await import('../../src/app.js');
  const db = await import('../../src/config/db.js');
  const models = await import('../../src/models/index.js');
  await db.connectDB();
  await Promise.all(Object.values(models).map((m) => m.init()));

  const api = request(app);
  return {
    app,
    api,
    ai,
    models,
    uploads,
    /** Register a user and return { token, user, auth } where auth sets the header. */
    async register(
      name = 'Test User',
      email = `user-${Math.random().toString(36).slice(2)}@test.dev`,
    ) {
      const res = await api
        .post('/api/auth/register')
        .send({ name, email, password: 'Passw0rd123' })
        .expect(201);
      const { token, user } = res.body.data;
      return { token, user, auth: { Authorization: `Bearer ${token}` } };
    },
    async stop() {
      await db.disconnectDB();
      await mongo.stop();
      await ai.close();
      fs.rmSync(uploads, { recursive: true, force: true });
    },
  };
}

/** Poll `fn` until it returns a truthy value (or fail after `timeoutMs`). */
export async function waitFor(fn, { timeoutMs = 5000, intervalMs = 25 } = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('waitFor: condition not met in time');
}

export const SAMPLES = path.resolve(import.meta.dirname, '../../../docs/sample-manuals');
