import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { startTestApp, waitFor } from './helpers/app.js';

let t;
let a;
let b;
let sessionId;
let reportId;

before(async () => {
  t = await startTestApp({ DAILY_CHAT_LIMIT: '3' });
  a = await t.register('Chat User');
  b = await t.register('Other User');
  const res = await t.api
    .post('/api/troubleshooting')
    .set(a.auth)
    .send({
      machine: { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200' },
      errorCode: 'ALM-2104',
      problemDescription: 'Spindle overheats after 20 minutes',
      useWebSearch: false,
    })
    .expect(202);
  sessionId = res.body.data.session.id;
  const done = await waitFor(async () => {
    const r = await t.api.get(`/api/troubleshooting/${sessionId}`).set(a.auth);
    return r.body.data.session.status === 'completed' && r.body.data;
  });
  reportId = done.report.id;
});
after(() => t.stop());

describe('follow-up chat', () => {
  test('answers with pinned context and stores both turns', async () => {
    const res = await t.api
      .post('/api/chat')
      .set(a.auth)
      .send({ sessionId, message: 'What should I check first?' })
      .expect(201);
    assert.match(res.body.data.assistantMessage.content, /coolant flow/);
    assert.equal(res.body.data.assistantMessage.citations[0].excerpt.length > 0, true);
    const [call] = t.ai.callsTo('POST /internal/generate');
    assert.equal(call.body.machine.model, 'VL-200');
    assert.equal(call.body.errorCode, 'ALM-2104');
    assert.match(call.body.reportSummary, /Restricted coolant flow/);
    assert.equal(call.body.useWebSearch, false);

    await t.api.post('/api/chat').set(a.auth).send({ sessionId, message: 'How?' }).expect(201);
    const second = t.ai.callsTo('POST /internal/generate')[1];
    assert.deepEqual(
      second.body.history.map((h) => h.role),
      ['user', 'assistant'],
    );
    const conv = await t.api.get(`/api/chat/${sessionId}`).set(a.auth).expect(200);
    assert.equal(conv.body.data.messages.length, 4);
  });

  test('ownership, validation and state', async () => {
    await t.api.post('/api/chat').set(b.auth).send({ sessionId, message: 'Hi there' }).expect(404);
    await t.api.get(`/api/chat/${sessionId}`).set(b.auth).expect(404);
    await t.api.post('/api/chat').set(a.auth).send({ sessionId, message: ' ' }).expect(400);
    const pending = await t.models.TroubleshootingSession.create({
      owner: a.user.id,
      machineSnapshot: { category: 'pump', manufacturer: 'A', model: 'B' },
      problemDescription: 'still running',
      status: 'processing',
    });
    await t.api
      .post('/api/chat')
      .set(a.auth)
      .send({ sessionId: pending.id, message: 'What now?' })
      .expect(409);
  });

  test('a failed answer saves nothing and does not use the daily allowance', async () => {
    const before = (await t.api.get('/api/chat/usage').set(a.auth)).body.data.usage.used;
    t.ai.override('POST /internal/generate', () => [
      503,
      { success: false, error: { code: 'llm_unavailable', message: 'busy' } },
    ]);
    const res = await t.api
      .post('/api/chat')
      .set(a.auth)
      .send({ sessionId, message: 'Third question?' })
      .expect(503);
    assert.match(res.body.message, /busy right now/);
    t.ai.reset();
    assert.equal(await t.models.ChatMessage.countDocuments({ session: sessionId }), 4);
    const afterUse = (await t.api.get('/api/chat/usage').set(a.auth)).body.data.usage.used;
    assert.equal(afterUse, before);
  });

  test('DAILY_CHAT_LIMIT (3) is enforced', async () => {
    await t.api
      .post('/api/chat')
      .set(a.auth)
      .send({ sessionId, message: 'Third one?' })
      .expect(201);
    const res = await t.api
      .post('/api/chat')
      .set(a.auth)
      .send({ sessionId, message: 'Fourth one?' })
      .expect(429);
    assert.match(res.body.message, /daily limit of 3 chat answers/);
  });
});

describe('reports, PDF and feedback', () => {
  test('report list, detail and PDF', async () => {
    const list = await t.api.get('/api/reports').set(a.auth).expect(200);
    assert.equal(list.body.data.reports.length, 1);
    await t.api.get(`/api/reports/${reportId}`).set(b.auth).expect(404);
    const pdf = await t.api
      .get(`/api/reports/${reportId}/pdf`)
      .set(a.auth)
      .buffer(true)
      .parse((res, cb) => {
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => cb(null, Buffer.concat(parts)));
      })
      .expect(200);
    assert.equal(pdf.headers['content-type'], 'application/pdf');
    assert.equal(pdf.body.subarray(0, 5).toString(), '%PDF-');
    assert.match(pdf.body.toString('latin1'), /YantraMitraPDFSans-Regular/);
    await t.api.get(`/api/reports/${reportId}/pdf`).set(b.auth).expect(404);
  });

  test('one feedback per user and target, changeable and withdrawable', async () => {
    const answer = await t.models.ChatMessage.findOne({ session: sessionId, role: 'assistant' });
    const question = await t.models.ChatMessage.findOne({ session: sessionId, role: 'user' });
    const first = await t.api
      .post('/api/feedback')
      .set(a.auth)
      .send({ targetType: 'report', targetId: reportId, type: 'helpful' })
      .expect(201);
    await t.api
      .post('/api/feedback')
      .set(a.auth)
      .send({ targetType: 'report', targetId: reportId, type: 'incorrect_source', comment: 'S1' })
      .expect(200);
    assert.equal(await t.models.Feedback.countDocuments({ report: reportId }), 1);
    await t.api
      .post('/api/feedback')
      .set(a.auth)
      .send({ targetType: 'message', targetId: question.id, type: 'helpful' })
      .expect(400);
    await t.api
      .post('/api/feedback')
      .set(b.auth)
      .send({ targetType: 'message', targetId: answer.id, type: 'helpful' })
      .expect(404);
    await t.api.delete(`/api/feedback/${first.body.data.feedback.id}`).set(b.auth).expect(404);
    await t.api.delete(`/api/feedback/${first.body.data.feedback.id}`).set(a.auth).expect(200);
    assert.equal(await t.models.Feedback.countDocuments({ report: reportId }), 0);
  });
});

describe('AI status passthrough', () => {
  test('signed-in users see the AI service status', async () => {
    await t.api.get('/api/system/ai-status').expect(401);
    const res = await t.api.get('/api/system/ai-status').set(a.auth).expect(200);
    assert.equal(res.body.data.aiService.authenticated, true);
  });
});
