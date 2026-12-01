/**
 * End-to-end verification of follow-up chat and troubleshooting history (Phase 10):
 *   POST /api/chat -> AI service /internal/generate (query rewrite + retrieval + Gemini
 *   + citation validation) -> ChatMessage documents; GET /api/chat/:sessionId;
 *   history filters on GET /api/troubleshooting.
 *
 * 10.3.1 multi-turn check: three questions in one session - the vague third question
 * ("How do I check it?") must be searched with the earlier topic and the session's
 * error code, and every answer must stay on the session's machine and cite only the
 * session's document.
 *
 * Requires the AI service on 127.0.0.1:8000 with GEMINI_API_KEY set. Uses 4 Gemini
 * requests (1 report + 3 answers) and no Tavily credits. Deletes everything it creates.
 *
 * Usage (from server/):  npm run verify:chat
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import config from '../src/config/env.js';
import {
  ChatMessage,
  Document,
  Machine,
  TroubleshootingReport,
  TroubleshootingSession,
  User,
} from '../src/models/index.js';
import aiClient from '../src/services/aiClient.js';

const SAMPLES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../docs/sample-manuals',
);
const VORTEX = 'vortex-vl200-lathe-operator-manual.pdf';
const stamp = Date.now();
const emails = [`verify-c1-${stamp}@yantramitra.test`, `verify-c2-${stamp}@yantramitra.test`];
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanup() {
  const users = await User.find({ email: { $in: emails } }).select('_id');
  for (const u of users) {
    for (const d of await Document.find({ owner: u._id })) {
      await aiClient
        .delete(`/internal/documents/${d.id}`, { query: { userId: String(u._id) } })
        .catch(() => {});
    }
    await Promise.all([
      ChatMessage.deleteMany({ owner: u._id }),
      Document.deleteMany({ owner: u._id }),
      Machine.deleteMany({ owner: u._id }),
      TroubleshootingReport.deleteMany({ owner: u._id }),
      TroubleshootingSession.deleteMany({ owner: u._id }),
    ]);
    fs.rmSync(path.join(config.uploads.dir, String(u._id)), { recursive: true, force: true });
  }
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
}

async function main() {
  await connectDB();
  const health = await aiClient.health();
  if (!health.reachable) {
    console.error('The AI service is not running on', config.aiService.url);
    process.exit(1);
  }
  const server = app.listen(config.port); // the AI service reports progress to this port
  const base = `http://127.0.0.1:${config.port}/api`;
  const call = async (method, p, { token, body, form } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    const [a, b] = await Promise.all(
      emails.map((email, i) =>
        call('POST', '/auth/register', {
          body: { name: `Chat User ${i + 1}`, email, password: 'Passw0rd123' },
        }),
      ),
    );
    const tokenA = a.body.data.token;
    const tokenB = b.body.data.token;
    const userA = a.body.data.user.id;

    const m = await call('POST', '/machines', {
      token: tokenA,
      body: { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200' },
    });
    const machineId = m.body.data.machine.id;
    const form = new FormData();
    form.append(
      'file',
      new Blob([fs.readFileSync(path.join(SAMPLES, VORTEX))], { type: 'application/pdf' }),
      VORTEX,
    );
    form.append('docType', 'manual');
    form.append('machine', machineId);
    let r = await call('POST', '/documents/upload', { token: tokenA, form });
    const docId = r.body.data.document.id;
    for (let i = 0; i < 240 && (await Document.findById(docId)).status !== 'indexed'; i += 1) {
      await sleep(500);
    }

    console.log('\nSession with a report (1 Gemini request)');
    r = await call('POST', '/troubleshooting', {
      token: tokenA,
      body: {
        machineId,
        errorCode: 'ALM-2104',
        problemDescription: 'Spindle overheats after about 20 minutes of heavy machining',
        symptoms: ['burning smell'],
        useWebSearch: false,
        documentIds: [docId],
      },
    });
    const sessionId = r.body.data.session.id;
    let session;
    for (let i = 0; i < 400; i += 1) {
      session = (await call('GET', `/troubleshooting/${sessionId}`, { token: tokenA })).body.data
        .session;
      if (['completed', 'failed'].includes(session.status)) break;
      await sleep(700);
    }
    check('report completed', session.status === 'completed', session.statusMessage);

    console.log('\nValidation, ownership and state');
    r = await call('POST', '/chat', { body: { sessionId, message: 'Hello there' } });
    check('no token → 401', r.status === 401);
    r = await call('POST', '/chat', { token: tokenA, body: { sessionId, message: ' ' } });
    check('empty question → 400', r.status === 400);
    r = await call('POST', '/chat', { token: tokenA, body: { sessionId: 'abc', message: 'Hi?' } });
    check('invalid session id → 400', r.status === 400);
    r = await call('POST', '/chat', { token: tokenB, body: { sessionId, message: 'What now?' } });
    check("another user's session → 404", r.status === 404);
    r = await call('GET', `/chat/${sessionId}`, { token: tokenB });
    check("another user's conversation → 404", r.status === 404);
    const failed = await TroubleshootingSession.create({
      owner: userA,
      machineSnapshot: { category: 'pump', manufacturer: 'Test', model: 'T-1' },
      problemDescription: 'failed analysis for the chat check',
      status: 'failed',
    });
    r = await call('POST', '/chat', {
      token: tokenA,
      body: { sessionId: failed.id, message: 'What now?' },
    });
    check('session without a report → 409', r.status === 409, r.body.message);
    r = await call('GET', `/chat/${sessionId}`, { token: tokenA });
    check(
      'empty conversation with session context',
      r.status === 200 &&
        r.body.data.messages.length === 0 &&
        r.body.data.session.machineSnapshot.model === 'VL-200' &&
        Boolean(r.body.data.session.report?.problemSummary),
    );
    const usageBefore = (await call('GET', '/chat/usage', { token: tokenA })).body.data.usage;

    console.log('\nMulti-turn conversation (3 Gemini requests)');
    const ask = (message) =>
      call('POST', '/chat', { token: tokenA, body: { sessionId, message, useWebSearch: false } });

    const t1 = await ask('What does alarm ALM 2104 mean on this lathe?');
    check('turn 1 → 201 with both messages', t1.status === 201, t1.body.message);
    const a1 = t1.body.data?.assistantMessage;
    check('turn 1 answer cites the manual', a1?.citations.length > 0);
    check(
      'citations point to the session document, with pages and a preview',
      a1?.citations.every((c) => c.document === docId && c.pageStart && c.excerpt),
    );
    check('turn 1 answer explains the alarm', /overtemp|temperature/i.test(a1?.content ?? ''));

    // Turn 2 is sent twice at once: one question at a time per session.
    const [t2, dup] = await Promise.all([
      ask('What coolant flow rate should the spindle jacket have?'),
      sleep(150).then(() => ask('What coolant flow rate should the spindle jacket have?')),
    ]);
    check('turn 2 → 201', t2.status === 201, t2.body.message);
    check('a second question while answering → 409', dup.status === 409, dup.body.message);

    const t3 = await ask('How do I check it?');
    check('turn 3 → 201', t3.status === 201, t3.body.message);
    const a3 = t3.body.data?.assistantMessage;
    const rewrite = a3?.retrieval?.stats?.rewrite;
    check(
      'vague follow-up searched with the earlier topic',
      /coolant flow rate/i.test(a3?.retrieval?.rewrittenQuery ?? ''),
      a3?.retrieval?.rewrittenQuery,
    );
    check(
      "and with the session's error code",
      rewrite?.errorCodes?.includes('ALM2104'),
      rewrite?.errorCodes?.join(','),
    );
    check(
      'machine context preserved: answer is about the coolant / spindle',
      /coolant|flow|jacket|spindle/i.test(a3?.content ?? ''),
    );
    check(
      'history sent to the model',
      a3?.retrieval?.stats?.historyTurnsUsed === 4,
      a3?.retrieval?.stats?.historyTurnsUsed,
    );

    console.log('\nStored conversation and hallucination checks');
    r = await call('GET', `/chat/${sessionId}`, { token: tokenA });
    const messages = r.body.data.messages;
    check('6 messages stored', messages.length === 6, messages.length);
    check(
      'in order, alternating user / assistant',
      messages.every((msg, i) => msg.role === (i % 2 ? 'assistant' : 'user')),
    );
    check('first stored question is turn 1', /ALM 2104/.test(messages[0]?.content ?? ''));
    const assistants = messages.filter((msg) => msg.role === 'assistant');
    check(
      'every inline [S#] marker has a stored citation',
      assistants.every((msg) => {
        const ids = new Set(msg.citations.map((c) => c.sourceId));
        return [...msg.content.matchAll(/S\d{1,3}/g)].every((x) => ids.has(x[0]));
      }),
    );
    check(
      'no invented citations left in any answer',
      assistants.every((msg) =>
        msg.citations.every((c) => c.document === docId || c.origin === 'web'),
      ),
    );
    const usageAfter = (await call('GET', '/chat/usage', { token: tokenA })).body.data.usage;
    check(
      'daily chat usage counted 3 answers (the rejected duplicate is not counted)',
      !usageBefore.limit || usageAfter.used - usageBefore.used === 3,
      `${usageBefore.used} → ${usageAfter.used} of ${usageAfter.limit}`,
    );

    console.log('\nHistory filters');
    const list = async (q) =>
      (await call('GET', `/troubleshooting?${q}`, { token: tokenA })).body.data.sessions;
    let found = await list('sort=activity');
    check(
      'sort by activity: the chatted session first, with its message count',
      found[0]?.id === sessionId && found[0]?.messageCount === 6,
      `${found[0]?.messageCount}`,
    );
    found = await list('errorCode=alm%202104');
    check('error-code filter ignores formatting', found.length === 1 && found[0].id === sessionId);
    found = await list('category=pump');
    check('category filter', found.length === 1 && found[0].id === failed.id);
    const today = new Date().toISOString().slice(0, 10);
    found = await list(`from=${today}&to=${today}`);
    check('date range including today', found.length === 2);
    found = await list('to=2020-01-01');
    check('date range in the past', found.length === 0);
    r = await call('GET', '/troubleshooting?from=not-a-date', { token: tokenA });
    check('invalid date → 400', r.status === 400);
  } finally {
    await cleanup();
    server.close();
    await disconnectDB();
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll chat & history checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await cleanup().catch(() => {});
  process.exit(1);
});
