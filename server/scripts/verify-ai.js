/**
 * Verifies the Express ↔ FastAPI integration. Requires the AI service to be running:
 *   (ai-service) .venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
 *
 * Usage (from server/):  npm run verify:ai
 */
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/index.js';
import aiClient, { createAiClient } from '../src/services/aiClient.js';

const email = `verify-ai-${Date.now()}@yantramitra.test`;
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}

const capture = (promise) =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error }),
  );

const REPORT_BODY = {
  sessionId: 's1',
  userId: 'u1',
  machine: { category: 'cnc_machine', manufacturer: 'Haas', model: 'ST-20' },
  problemDescription: 'Spindle overheats after 20 minutes of cutting',
  symptoms: ['burning smell'],
};

async function main() {
  await connectDB();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, token) => {
    const res = await fetch(base + path, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    console.log('\nExpress health');
    let r = await call('/health');
    check(
      'GET /api/health reports AI service reachable',
      r.status === 200 && r.body.aiService?.reachable === true,
      JSON.stringify(r.body.aiService),
    );

    console.log('\nAuthenticated round trip Express → FastAPI');
    const reg = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'AI Verify', email, password: 'Passw0rd123' }),
    }).then((x) => x.json());
    const token = reg.data.token;
    r = await call('/system/ai-status');
    check('ai-status requires a signed-in user (401)', r.status === 401);
    r = await call('/system/ai-status?refresh=true', token);
    check(
      'ai-status → FastAPI authenticated',
      r.status === 200 && r.body.data.aiService.authenticated === true,
    );
    check(
      'Gemini key accepted and primary model available',
      r.body.data?.gemini?.reachable === true && r.body.data.gemini.primary?.available === true,
      r.body.data?.gemini?.primary?.model,
    );

    console.log('\nError mapping');
    // /internal/generate (follow-up chat) is implemented in Phase 10, so it still returns 501.
    let x = await capture(
      aiClient.post('/internal/generate', {
        sessionId: 's1',
        userId: 'u1',
        question: 'What should I check next?',
        machine: REPORT_BODY.machine,
      }),
    );
    check(
      'valid contract → 501 "not implemented" passed through',
      x.error?.statusCode === 501 && x.error.code === 'not_implemented',
      x.error?.message,
    );

    x = await capture(
      aiClient.post('/internal/report', { ...REPORT_BODY, machine: { category: 'spaceship' } }),
    );
    check(
      'contract violation (422) → 502 with field details',
      x.error?.statusCode === 502 && x.error.details?.some((d) => d.field === 'machine.category'),
    );

    x = await capture(createAiClient({ apiKey: 'wrong-key-'.padEnd(40, 'x') }).status());
    check(
      'wrong internal key → 502 config error (key never echoed)',
      x.error?.statusCode === 502 &&
        /INTERNAL_API_KEY/.test(x.error.message) &&
        !x.error.message.includes('wrong-key'),
    );

    x = await capture(aiClient.get('/internal/nope'));
    check('unknown AI route → 404', x.error?.statusCode === 404);

    console.log('\nResilience');
    const down = createAiClient({ baseUrl: 'http://127.0.0.1:8999', retryDelayMs: 100 });
    let t = Date.now();
    x = await capture(down.get('/internal/status'));
    const elapsed = Date.now() - t;
    check(
      'service down → 503 "not reachable"',
      x.error?.statusCode === 503 && x.error.code === 'ai_unreachable',
    );
    check('idempotent GET retried with back-off (2 retries)', elapsed >= 280, `${elapsed} ms`);
    t = Date.now();
    x = await capture(down.post('/internal/report', REPORT_BODY));
    check(
      'POST not retried by default',
      x.error?.statusCode === 503 && Date.now() - t < 250,
      `${Date.now() - t} ms`,
    );
    check('health() never throws when service is down', (await down.health()).reachable === false);

    // A 5 ms timeout on a call that needs a Gemini round trip must time out.
    x = await capture(
      createAiClient().request('GET', '/internal/status', { query: { refresh: true }, timeout: 5 }),
    );
    check(
      'slow response → 504 timeout',
      x.error?.statusCode === 504 && x.error.code === 'ai_timeout',
    );
  } finally {
    await User.deleteOne({ email });
    console.log('\n  (temporary user deleted)');
    server.close();
    await disconnectDB();
  }

  console.log(
    failures === 0 ? '\nALL AI INTEGRATION CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await User.deleteOne({ email }).catch(() => {});
  process.exit(1);
});
