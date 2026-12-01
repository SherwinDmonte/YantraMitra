import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { startTestApp, waitFor } from './helpers/app.js';

let t;
let a;
let b;
const typedMachine = { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200' };
const body = (extra = {}) => ({
  machine: typedMachine,
  errorCode: 'ALM-2104',
  problemDescription: 'Spindle overheats after 20 minutes',
  symptoms: ['burning smell'],
  useWebSearch: false,
  ...extra,
});

before(async () => {
  t = await startTestApp({ DAILY_REPORT_LIMIT: '4' });
  a = await t.register('Analyst');
  b = await t.register('Other User');
});
after(() => t.stop());

const finished = (user, id) =>
  waitFor(async () => {
    const res = await t.api.get(`/api/troubleshooting/${id}`).set(user.auth);
    return ['completed', 'failed'].includes(res.body.data.session.status) && res.body.data;
  });

describe('analysis lifecycle', () => {
  let sessionId;

  test('202, then the background runner stores the report', async () => {
    const res = await t.api.post('/api/troubleshooting').set(a.auth).send(body()).expect(202);
    sessionId = res.body.data.session.id;
    assert.equal(res.body.data.session.status, 'pending');
    assert.equal(res.body.data.session.title, 'ALM-2104 - Spindle overheats after 20 minutes');
    const data = await finished(a, sessionId);
    assert.equal(data.session.status, 'completed');
    assert.equal(data.report.sources[0].sourceClass, 'official'); // stored since Phase 11
    const [call] = t.ai.callsTo('POST /internal/report');
    assert.equal(call.body.userId, a.user.id);
    assert.equal(call.body.errorCode, 'ALM-2104');
  });

  test('validation and ownership', async () => {
    await t.api
      .post('/api/troubleshooting')
      .set(a.auth)
      .send(body({ problemDescription: 'hot' }))
      .expect(400);
    await t.api
      .post('/api/troubleshooting')
      .set(a.auth)
      .send(body({ machineId: '0123456789abcdef01234567' }))
      .expect(400); // saved machine and typed machine together
    await t.api.get(`/api/troubleshooting/${sessionId}`).set(b.auth).expect(404);
    await t.api.post(`/api/troubleshooting/${sessionId}/retry`).set(b.auth).expect(404);
    await t.api.post(`/api/troubleshooting/${sessionId}/retry`).set(a.auth).expect(409);
  });

  test('an AI failure is stored with a friendly message and can be retried', async () => {
    t.ai.override('POST /internal/report', () => [
      503,
      { success: false, error: { code: 'llm_unavailable', message: 'busy' } },
    ]);
    const res = await t.api.post('/api/troubleshooting').set(a.auth).send(body()).expect(202);
    const failed = await finished(a, res.body.data.session.id);
    assert.equal(failed.session.status, 'failed');
    assert.equal(failed.session.failureCode, 'llm_unavailable');
    assert.match(failed.session.statusMessage, /busy right now/);
    t.ai.reset();
    await t.api
      .post(`/api/troubleshooting/${res.body.data.session.id}/retry`)
      .set(a.auth)
      .expect(202);
    const retried = await finished(a, res.body.data.session.id);
    assert.equal(retried.session.status, 'completed');
  });

  test('a daily-quota error from the AI service is explained', async () => {
    t.ai.override('POST /internal/report', () => [
      429,
      { success: false, error: { code: 'daily_quota_exhausted', message: 'quota' } },
    ]);
    const res = await t.api.post('/api/troubleshooting').set(a.auth).send(body()).expect(202);
    const failed = await finished(a, res.body.data.session.id);
    assert.match(failed.session.statusMessage, /daily quota/);
    t.ai.reset();
  });

  test('DAILY_REPORT_LIMIT counts new analyses and retries, for all users (limit 4)', async () => {
    // Used so far: 3 new + 1 retry = 4.
    const usage = await t.api.get('/api/troubleshooting/usage').set(a.auth).expect(200);
    assert.deepEqual([usage.body.data.usage.used, usage.body.data.usage.remaining], [4, 0]);
    const res = await t.api.post('/api/troubleshooting').set(a.auth).send(body()).expect(429);
    assert.match(res.body.message, /daily limit of 4 analyses/);
    await t.api.post('/api/troubleshooting').set(b.auth).send(body()).expect(429); // shared
  });
});

describe('history', () => {
  test('list with filters, scoped to the user', async () => {
    const list = await t.api.get('/api/troubleshooting?sort=newest').set(a.auth).expect(200);
    assert.equal(list.body.data.pagination.total, 3);
    const failed = await t.api.get('/api/troubleshooting?status=failed').set(a.auth).expect(200);
    assert.equal(failed.body.data.sessions.length, 1);
    const code = await t.api
      .get('/api/troubleshooting?errorCode=alm%202104')
      .set(a.auth)
      .expect(200);
    assert.equal(code.body.data.sessions.length, 3); // formatting does not matter
    const none = await t.api.get('/api/troubleshooting?category=pump').set(a.auth).expect(200);
    assert.equal(none.body.data.sessions.length, 0);
    const other = await t.api.get('/api/troubleshooting').set(b.auth).expect(200);
    assert.equal(other.body.data.pagination.total, 0);
    await t.api.get('/api/troubleshooting?from=not-a-date').set(a.auth).expect(400);
  });

  test('delete history needs confirmation and keeps other users intact', async () => {
    // The daily limit is shared by all users and is used up, so B's session is seeded.
    await t.models.TroubleshootingSession.create({
      owner: b.user.id,
      machineSnapshot: typedMachine,
      problemDescription: 'Other user problem',
      status: 'completed',
    });
    await t.api.delete('/api/troubleshooting').set(a.auth).send({ confirm: 'yes' }).expect(400);
    const res = await t.api
      .delete('/api/troubleshooting')
      .set(a.auth)
      .send({ confirm: 'DELETE' })
      .expect(200);
    assert.equal(res.body.data.deletedSessions, 3);
    assert.equal(await t.models.TroubleshootingReport.countDocuments({ owner: a.user.id }), 0);
    assert.equal(await t.models.TroubleshootingSession.countDocuments({ owner: b.user.id }), 1);
  });
});

describe('progress callback', () => {
  test('only the AI service (internal key) can report progress', async () => {
    const s = await t.models.TroubleshootingSession.create({
      owner: b.user.id,
      machineSnapshot: typedMachine,
      problemDescription: 'progress test',
      status: 'processing',
    });
    await t.api
      .post(`/api/internal/troubleshooting/${s.id}/progress`)
      .send({ stage: 'generating' })
      .expect(401);
    const res = await t.api
      .post(`/api/internal/troubleshooting/${s.id}/progress`)
      .set('X-Internal-API-Key', process.env.INTERNAL_API_KEY)
      .send({ stage: 'generating' })
      .expect(200);
    assert.equal(res.body.data.updated, true);
    const stored = await t.models.TroubleshootingSession.findById(s.id);
    assert.equal(stored.stage, 'generating');
  });
});
