/**
 * Verification of the configurable daily analysis limit (DAILY_REPORT_LIMIT).
 *
 * - The counter is atomic: 12 simultaneous reservations against a limit of 3 give
 *   exactly 3 successes and 9 "429 limit reached" errors.
 * - A released slot can be used again; limit 0 disables the check.
 * - Over HTTP, a full day returns 429 before any session is created, and
 *   GET /api/troubleshooting/usage reports the configured limit.
 *
 * Uses a private test day key for the counter tests. The HTTP check temporarily fills
 * today's real counter and restores its exact previous value afterwards.
 * Needs MongoDB only (no AI service, no Gemini calls). Deletes everything it creates.
 *
 * Usage (from server/):  npm run verify:report-limit
 */
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import config from '../src/config/env.js';
import { DailyUsage, TroubleshootingSession, User } from '../src/models/index.js';
import {
  pacificDay,
  releaseReportSlot,
  reportUsage,
  reserveReportSlot,
} from '../src/services/reportQuota.js';

const stamp = Date.now();
const TEST_DAY = `verify-${stamp}`;
const email = `verify-limit-${stamp}@yantramitra.test`;
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}

async function main() {
  await connectDB();
  await DailyUsage.init(); // make sure the unique index on `day` exists
  const today = pacificDay();
  const before = await DailyUsage.findOne({ day: today }).lean();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, p, { token, body } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    console.log('\nAtomic counter (test day key)');
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => reserveReportSlot(3, TEST_DAY)),
    );
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const limited = results.filter((r) => r.reason?.statusCode === 429).length;
    check('12 concurrent reservations, limit 3 -> exactly 3 succeed', ok === 3, `ok=${ok}`);
    check('the other 9 get 429', limited === 9, `429=${limited}`);
    const usage = await reportUsage(3, TEST_DAY);
    check('usage shows 3 used, 0 remaining', usage.used === 3 && usage.remaining === 0);
    check(
      '429 message explains the reset and the setting',
      /midnight US Pacific/.test(results.find((r) => r.reason)?.reason.message) &&
        /DAILY_REPORT_LIMIT/.test(results.find((r) => r.reason)?.reason.message),
    );

    await releaseReportSlot(3, TEST_DAY);
    check(
      'a released slot can be reserved again',
      await reserveReportSlot(3, TEST_DAY).then(
        () => true,
        () => false,
      ),
    );
    check(
      'limit 0 disables the check',
      await reserveReportSlot(0, TEST_DAY).then(
        () => true,
        () => false,
      ),
    );
    check(
      'a higher limit allows more on the same day',
      await reserveReportSlot(5, TEST_DAY).then(
        () => true,
        () => false,
      ),
    );

    console.log('\nHTTP (configured limit: %s)', config.aiService.dailyReportLimit || 'off');
    const reg = await call('POST', '/auth/register', {
      body: { name: 'Limit User', email, password: 'Passw0rd123' },
    });
    const token = reg.body.data.token;
    const u = await call('GET', '/troubleshooting/usage', { token });
    check(
      'GET /troubleshooting/usage returns the configured limit',
      u.status === 200 && u.body.data.usage.limit === config.aiService.dailyReportLimit,
      JSON.stringify(u.body.data?.usage),
    );
    check('usage requires login', (await call('GET', '/troubleshooting/usage')).status === 401);

    if (config.aiService.dailyReportLimit) {
      // Fill today's counter, try to start an analysis, then restore the real value.
      await DailyUsage.updateOne(
        { day: today },
        { $set: { reports: config.aiService.dailyReportLimit } },
        { upsert: true },
      );
      const r = await call('POST', '/troubleshooting', {
        token,
        body: {
          machine: { category: 'pump', manufacturer: 'Test', model: 'T-1' },
          problemDescription: 'Pump makes a grinding noise at start-up',
          useWebSearch: false,
        },
      });
      check('a full day returns 429', r.status === 429, `status=${r.status}`);
      check('the response explains the limit', /daily limit/.test(r.body.message ?? ''));
      const created = await TroubleshootingSession.countDocuments({ owner: reg.body.data.user.id });
      check('no session is created when the limit is reached', created === 0);
      const full = await call('GET', '/troubleshooting/usage', { token });
      check('usage shows 0 remaining', full.body.data.usage.remaining === 0);
    }
  } finally {
    // Restore today's real counter exactly as it was.
    if (before) await DailyUsage.replaceOne({ _id: before._id }, before);
    else await DailyUsage.deleteOne({ day: today });
    await DailyUsage.deleteOne({ day: TEST_DAY });
    const user = await User.findOne({ email });
    if (user) {
      await TroubleshootingSession.deleteMany({ owner: user._id });
      await User.deleteOne({ _id: user._id });
    }
    server.close();
    await disconnectDB();
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll report-limit checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
