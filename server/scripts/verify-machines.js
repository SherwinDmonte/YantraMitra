/**
 * End-to-end verification of the Machines API and dashboard stats.
 *
 * Creates two temporary users, exercises every endpoint (including cross-user
 * access), seeds a few sessions/reports/documents directly for the dashboard,
 * then deletes everything it created.
 *
 * Usage (from server/):  npm run verify:machines
 */
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  Document,
  Machine,
  TroubleshootingReport,
  TroubleshootingSession,
  User,
} from '../src/models/index.js';

const stamp = Date.now();
const emails = [`verify-m1-${stamp}@yantramitra.test`, `verify-m2-${stamp}@yantramitra.test`];
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}

async function cleanup() {
  const users = await User.find({ email: { $in: emails } }).select('_id');
  const ids = users.map((u) => u._id);
  await Promise.all([
    Machine.deleteMany({ owner: { $in: ids } }),
    TroubleshootingSession.deleteMany({ owner: { $in: ids } }),
    TroubleshootingReport.deleteMany({ owner: { $in: ids } }),
    Document.deleteMany({ owner: { $in: ids } }),
  ]);
  await User.deleteMany({ _id: { $in: ids } });
}

async function main() {
  await connectDB();
  await Promise.all([Machine.syncIndexes(), TroubleshootingSession.syncIndexes()]);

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
    const [a, b] = await Promise.all(
      emails.map((email, i) =>
        call('POST', '/auth/register', {
          body: { name: `Verify User ${i + 1}`, email, password: 'Passw0rd123' },
        }),
      ),
    );
    const tokenA = a.body.data.token;
    const tokenB = b.body.data.token;
    const userA = await User.findOne({ email: emails[0] });

    console.log('\nCreate');
    let r = await call('POST', '/machines', { token: tokenA, body: { category: 'pump' } });
    check(
      'missing manufacturer/model -> 400 with field details',
      r.status === 400 && r.body.details?.some((d) => d.field === 'manufacturer'),
    );
    r = await call('POST', '/machines', {
      token: tokenA,
      body: { category: 'spaceship', manufacturer: 'X', model: 'Y' },
    });
    check('invalid category -> 400', r.status === 400);
    r = await call('POST', '/machines', {
      token: tokenA,
      body: { category: 'other', manufacturer: 'X', model: 'Y' },
    });
    check(
      '"other" without customCategory -> 400',
      r.status === 400 && r.body.details?.[0]?.field === 'customCategory',
    );
    r = await call('POST', '/machines', {
      token: tokenA,
      body: { category: 'pump', manufacturer: 'X', model: 'Y', owner: userA._id },
    });
    check('unknown field (owner) rejected -> 400', r.status === 400);

    r = await call('POST', '/machines', {
      token: tokenA,
      body: {
        name: 'Line 3 Lathe',
        category: 'cnc_machine',
        manufacturer: 'Haas',
        model: 'ST-20',
        serialNumber: 'SN-1001',
        ageYears: 6,
        operatingConditions: 'Two shifts, coolant-heavy steel turning',
        location: 'Bay 3',
      },
    });
    check('valid machine created -> 201', r.status === 201 && r.body.data.machine.id);
    const lathe = r.body.data.machine;
    check('owner not exposed as a different user', String(lathe.owner) === String(userA._id));

    r = await call('POST', '/machines', {
      token: tokenA,
      body: { category: 'pump', manufacturer: 'Grundfos', model: 'CR 10', serialNumber: 'SN-1001' },
    });
    check('duplicate serial for same user -> 409', r.status === 409);
    r = await call('POST', '/machines', {
      token: tokenB,
      body: { category: 'pump', manufacturer: 'Grundfos', model: 'CR 10', serialNumber: 'SN-1001' },
    });
    check('same serial allowed for a different user -> 201', r.status === 201);
    const machineB = r.body.data.machine;

    r = await call('POST', '/machines', {
      token: tokenA,
      body: {
        category: 'pump',
        manufacturer: 'Grundfos',
        model: 'CR 10',
        ageYears: null,
        name: '',
      },
    });
    check(
      'optional empty values accepted -> 201',
      r.status === 201 && r.body.data.machine.name === undefined,
    );
    const pump = r.body.data.machine;
    r = await call('POST', '/machines', {
      token: tokenA,
      body: {
        category: 'other',
        customCategory: 'Cooling tower',
        manufacturer: 'Baltimore Aircoil',
        model: 'S3000E',
      },
    });
    check('"other" with customCategory -> 201', r.status === 201);

    console.log('\nList, filter, search, paginate');
    r = await call('GET', '/machines', { token: tokenA });
    check('lists only own machines (3)', r.status === 200 && r.body.data.pagination.total === 3);
    r = await call('GET', '/machines?category=pump', { token: tokenA });
    check(
      'category filter',
      r.body.data.machines.length === 1 && r.body.data.machines[0].category === 'pump',
    );
    r = await call('GET', '/machines?search=haas', { token: tokenA });
    check('case-insensitive search by manufacturer', r.body.data.machines.length === 1);
    r = await call('GET', '/machines?search=SN-10', { token: tokenA });
    check('search by serial number', r.body.data.machines.length === 1);
    r = await call('GET', `/machines?search=${encodeURIComponent('(.*+')}`, { token: tokenA });
    check(
      'regex special characters are escaped (no error)',
      r.status === 200 && r.body.data.machines.length === 0,
    );
    r = await call('GET', '/machines?limit=2&page=2&sort=oldest', { token: tokenA });
    check(
      'pagination (page 2 of 2)',
      r.body.data.machines.length === 1 && r.body.data.pagination.totalPages === 2,
    );
    r = await call('GET', '/machines?limit=500', { token: tokenA });
    check('limit above 100 rejected -> 400', r.status === 400);

    console.log('\nRead / update');
    r = await call('GET', `/machines/${lathe.id}`, { token: tokenA });
    check(
      'get own machine -> 200 with sessions/documents arrays',
      r.status === 200 &&
        Array.isArray(r.body.data.sessions) &&
        Array.isArray(r.body.data.documents),
    );
    r = await call('GET', '/machines/not-an-id', { token: tokenA });
    check('invalid id -> 400', r.status === 400);
    r = await call('GET', `/machines/${machineB.id}`, { token: tokenA });
    check("another user's machine -> 404 (not leaked)", r.status === 404);
    r = await call('PUT', `/machines/${machineB.id}`, { token: tokenA, body: { model: 'hacked' } });
    check("cannot update another user's machine -> 404", r.status === 404);
    r = await call('DELETE', `/machines/${machineB.id}`, { token: tokenA });
    check("cannot delete another user's machine -> 404", r.status === 404);

    r = await call('PUT', `/machines/${lathe.id}`, {
      token: tokenA,
      body: { ageYears: 7, location: null },
    });
    check(
      'partial update + clearing a field',
      r.status === 200 &&
        r.body.data.machine.ageYears === 7 &&
        r.body.data.machine.location === undefined &&
        r.body.data.machine.manufacturer === 'Haas',
    );
    r = await call('PUT', `/machines/${lathe.id}`, { token: tokenA, body: { category: 'other' } });
    check('switching to "other" without customCategory -> 400', r.status === 400);
    r = await call('PUT', `/machines/${lathe.id}`, { token: tokenA, body: {} });
    check('empty update -> 400', r.status === 400);
    r = await call('GET', '/machines');
    check('no token -> 401', r.status === 401);

    console.log('\nDashboard');
    // Seed sessions/reports/documents directly (their APIs arrive in later phases).
    const snapshot = { category: 'cnc_machine', manufacturer: 'Haas', model: 'ST-20' };
    const [s1, s2] = await Promise.all([
      TroubleshootingSession.create({
        owner: userA._id,
        machine: lathe.id,
        machineSnapshot: snapshot,
        problemDescription: 'Spindle overheating',
        errorCode: 'alm-2104',
        status: 'completed',
      }),
      TroubleshootingSession.create({
        owner: userA._id,
        machine: lathe.id,
        machineSnapshot: snapshot,
        problemDescription: 'Spindle overheating again',
        errorCode: 'ALM 2104',
        status: 'completed',
      }),
      TroubleshootingSession.create({
        owner: userA._id,
        machine: pump.id,
        machineSnapshot: { category: 'pump', manufacturer: 'Grundfos', model: 'CR 10' },
        problemDescription: 'Low discharge pressure',
        errorCode: 'E-07',
      }),
    ]);
    await TroubleshootingReport.create({
      owner: userA._id,
      session: s1._id,
      problemSummary: 'Coolant restriction',
      confidence: { level: 'high', score: 0.82 },
    });
    await Document.create({
      owner: userA._id,
      title: 'ST-20 Operator Manual',
      status: 'indexed',
      checksum: 'a'.repeat(64),
    });
    await Document.create({
      owner: userA._id,
      title: 'CR 10 Service Guide',
      status: 'queued',
      checksum: 'b'.repeat(64),
    });

    r = await call('GET', '/dashboard/stats?tz=Asia/Kolkata', { token: tokenA });
    const d = r.body.data;
    check('stats -> 200', r.status === 200);
    check(
      'totals: 3 sessions, 3 machines, 2 analysed, 2 docs (1 indexed), 1 report',
      d.totals.sessions === 3 &&
        d.totals.machinesRegistered === 3 &&
        d.totals.machinesAnalysed === 2 &&
        d.totals.documents === 2 &&
        d.totals.documentsIndexed === 1 &&
        d.totals.reports === 1,
      JSON.stringify(d.totals),
    );
    const alm = d.recentErrorCodes.find((c) => c.normalized === 'ALM2104');
    check(
      'error codes grouped after normalisation (ALM2104 x2)',
      alm?.count === 2 && d.recentErrorCodes.length === 2,
    );
    check(
      '30-day series, today has 3 sessions',
      d.charts.sessionsOverTime.length === 30 && d.charts.sessionsOverTime.at(-1).count === 3,
    );
    check(
      'sessions by category',
      d.charts.sessionsByCategory.find((c) => c.category === 'cnc_machine')?.count === 2,
    );
    check(
      'recent report populated with session',
      d.recentReports[0]?.session?.machineSnapshot?.model === 'ST-20',
    );
    check('activity feed merges types', new Set(d.recentActivity.map((x) => x.type)).size === 4);
    r = await call('GET', '/dashboard/stats?tz=Mars/Olympus', { token: tokenA });
    check('invalid time zone -> 400', r.status === 400);
    r = await call('GET', '/dashboard/stats', { token: tokenB });
    check(
      "user B's dashboard excludes user A's data",
      r.body.data.totals.sessions === 0 && r.body.data.totals.machinesRegistered === 1,
    );

    console.log('\nDelete');
    r = await call('GET', `/machines/${lathe.id}`, { token: tokenA });
    check('machine detail shows linked sessions (2)', r.body.data.sessionCount === 2);
    r = await call('GET', '/machines', { token: tokenA });
    check(
      'list includes per-machine session counts',
      r.body.data.machines.find((m) => m.id === lathe.id)?.sessionCount === 2,
    );
    r = await call('DELETE', `/machines/${lathe.id}`, { token: tokenA });
    check(
      'delete -> 200, 2 sessions unlinked',
      r.status === 200 && r.body.data.unlinkedSessions === 2,
    );
    const kept = await TroubleshootingSession.findById(s2._id);
    check(
      'sessions kept with machine snapshot after delete',
      kept && !kept.machine && kept.machineSnapshot.model === 'ST-20',
    );
    r = await call('GET', `/machines/${lathe.id}`, { token: tokenA });
    check('deleted machine -> 404', r.status === 404);
  } finally {
    await cleanup();
    console.log('\n  (temporary users and their data deleted)');
    server.close();
    await disconnectDB();
  }

  console.log(
    failures === 0
      ? '\nALL MACHINE & DASHBOARD CHECKS PASSED\n'
      : `\n${failures} CHECK(S) FAILED\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await cleanup().catch(() => {});
  process.exit(1);
});
