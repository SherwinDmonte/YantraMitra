/**
 * Verification of Phase 11: reports API + PDF export, feedback, dashboard feedback
 * summary, settings preferences and data management (bulk deletes).
 *
 * Reports are seeded directly in MongoDB (no Gemini requests). One real manual is
 * uploaded to check that "delete all documents" also clears the search index, so the
 * AI service must be running on 127.0.0.1:8000 (no Gemini or Tavily use).
 * Deletes everything it creates.
 *
 * Usage (from server/):  npm run verify:reports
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
  Feedback,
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
const emails = [`verify-r1-${stamp}@yantramitra.test`, `verify-r2-${stamp}@yantramitra.test`];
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
    await Promise.all(
      [ChatMessage, Document, Feedback, Machine, TroubleshootingReport, TroubleshootingSession].map(
        (M) => M.deleteMany({ owner: u._id }),
      ),
    );
    fs.rmSync(path.join(config.uploads.dir, String(u._id)), { recursive: true, force: true });
  }
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
}

const finding = (text, evidenceType, citations = ['S1'], extra = {}) => ({
  text,
  evidenceType,
  citations,
  ...extra,
});

async function seedReport(owner, { machine, errorCode, problem, confidence, insufficient, web }) {
  const session = await TroubleshootingSession.create({
    owner,
    machineSnapshot: machine,
    title: `${errorCode ? `${errorCode} - ` : ''}${problem}`,
    errorCode,
    problemDescription: problem,
    symptoms: ['burning smell'],
    status: 'completed',
    stage: 'done',
  });
  const sources = insufficient
    ? []
    : [
        { sourceId: 'S1', origin: 'knowledge_base', title: 'Operator manual', pageStart: 2 },
        ...(web
          ? [
              {
                sourceId: 'S2',
                origin: 'web',
                title: 'Official service bulletin',
                url: 'https://www.example.com/bulletin.pdf',
                isOfficial: true,
                sourceClass: 'official',
                retrievedAt: new Date(),
              },
            ]
          : []),
      ];
  const report = await TroubleshootingReport.create({
    owner,
    session: session._id,
    problemSummary: `${machine.manufacturer} ${machine.model}: ${problem} [S1]. Flow ≥ 8 L/min, 100 Ω sensor.`,
    machineInformation: machine,
    reportedSymptoms: ['burning smell', 'स्पिंडल बहुत गरम हो जाता है', 'outlet ≥ 45 °C, ⌀ 40 mm ✓'],
    errorCodeAnalysis: errorCode ? `${errorCode} means overtemperature [S1].` : undefined,
    possibleCauses: [
      finding('Restricted coolant flow', 'confirmed', ['S1'], { likelihood: 'high' }),
    ],
    supportingEvidence: insufficient
      ? []
      : [{ sourceId: 'S1', excerpt: 'ALM 2104 SPINDLE OVERTEMPERATURE' }],
    diagnosticSteps: [finding('Check the coolant flow', 'inferred')],
    correctiveActions: [finding('Flush the jacket', 'requires_verification', [])],
    safetyPrecautions: ['Lock out the machine before opening covers.'],
    sources,
    confidence: {
      level: confidence,
      score: confidence === 'low' ? 0.15 : 0.62,
      rationale: 'Test.',
    },
    evidenceQuality: {
      level: confidence,
      knowledgeBaseSources: insufficient ? 0 : 1,
      webSources: web ? 1 : 0,
      officialSources: web ? 1 : 0,
      insufficientEvidence: insufficient,
    },
    generation: { model: 'test-model', promptVersion: 'report-v1', latencyMs: 1234 },
  });
  session.report = report._id;
  await session.save();
  return { session, report };
}

async function main() {
  await connectDB();
  const health = await aiClient.health();
  if (!health.reachable) {
    console.error('The AI service is not running on', config.aiService.url);
    process.exit(1);
  }
  const server = app.listen(config.port); // the AI service reports indexing progress here
  const base = `http://127.0.0.1:${config.port}/api`;
  const call = async (method, p, { token, body, form, raw } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    });
    if (raw) return res;
    return { status: res.status, body: await res.json() };
  };

  try {
    const [a, b] = await Promise.all(
      emails.map((email, i) =>
        call('POST', '/auth/register', {
          body: { name: `Report User ${i + 1}`, email, password: 'Passw0rd123' },
        }),
      ),
    );
    const tokenA = a.body.data.token;
    const tokenB = b.body.data.token;
    const userA = a.body.data.user.id;
    const userB = b.body.data.user.id;

    const lathe = { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200' };
    const pump = { category: 'pump', manufacturer: 'Aqua', model: 'P-10' };
    const r1 = await seedReport(userA, {
      machine: lathe,
      errorCode: 'ALM-2104',
      problem: 'Spindle overheats under load',
      confidence: 'medium',
      insufficient: false,
      web: true,
    });
    const r2 = await seedReport(userA, {
      machine: pump,
      problem: 'Pump makes a grinding noise',
      confidence: 'low',
      insufficient: true,
    });
    const rB = await seedReport(userB, {
      machine: pump,
      problem: 'Other user pump problem',
      confidence: 'low',
      insufficient: true,
    });

    console.log('\nReports API');
    let r = await call('GET', '/reports');
    check('no token → 401', r.status === 401);
    r = await call('GET', '/reports', { token: tokenA });
    check(
      'lists only own reports, newest first',
      r.status === 200 &&
        r.body.data.reports.length === 2 &&
        r.body.data.reports[0].id === r2.report.id &&
        r.body.data.pagination.total === 2,
    );
    check('list rows carry the session title', Boolean(r.body.data.reports[0].session?.title));
    const count = async (q) =>
      (await call('GET', `/reports?${q}`, { token: tokenA })).body.data?.pagination?.total;
    check('filter confidence=low', (await count('confidence=low')) === 1);
    check('filter insufficient=true', (await count('insufficient=true')) === 1);
    check('filter insufficient=false', (await count('insufficient=false')) === 1);
    check('filter category=cnc_machine', (await count('category=cnc_machine')) === 1);
    check('search by manufacturer', (await count('search=vortex')) === 1);
    check('date range in the future', (await count('from=2099-01-01')) === 0);
    check(
      'pagination',
      (await call('GET', '/reports?limit=1&page=2', { token: tokenA })).body.data.reports.length ===
        1,
    );
    r = await call('GET', '/reports?confidence=certain', { token: tokenA });
    check('invalid filter → 400', r.status === 400);

    r = await call('GET', `/reports/${r1.report.id}`, { token: tokenA });
    check(
      'get report with its session',
      r.status === 200 &&
        r.body.data.report.id === r1.report.id &&
        r.body.data.session.title.startsWith('ALM-2104') &&
        r.body.data.feedback === null,
    );
    check(
      'web source keeps its source class (Phase 9 fix)',
      r.body.data.report.sources.find((s) => s.sourceId === 'S2')?.sourceClass === 'official',
    );
    r = await call('GET', `/reports/${rB.report.id}`, { token: tokenA });
    check("another user's report → 404", r.status === 404);
    r = await call('GET', '/reports/not-an-id', { token: tokenA });
    check('invalid id → 400', r.status === 400);

    console.log('\nPDF export');
    const pdf = await call('GET', `/reports/${r1.report.id}/pdf`, { token: tokenA, raw: true });
    const bytes = Buffer.from(await pdf.arrayBuffer());
    check(
      '200 application/pdf',
      pdf.status === 200 && pdf.headers.get('content-type') === 'application/pdf',
    );
    check(
      'download file name from machine and code',
      /filename="yantramitra-report-vortex-vl-200-alm-2104\.pdf"/.test(
        pdf.headers.get('content-disposition') ?? '',
      ),
      pdf.headers.get('content-disposition'),
    );
    check('valid PDF file', bytes.subarray(0, 5).toString() === '%PDF-' && bytes.includes('%%EOF'));
    const pageCount = (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    check('has pages', pageCount >= 1, `${pageCount} page(s), ${bytes.length} bytes`);
    check('not cached', pdf.headers.get('cache-control')?.includes('no-store'));
    const raw = bytes.toString('latin1');
    check(
      'bundled Noto-based font embedded, no standard-font fallback (D35)',
      /YantraMitraPDFSans-Regular/.test(raw) &&
        /YantraMitraPDFSans-Bold/.test(raw) &&
        !/Helvetica/.test(raw),
    );
    const pdfDir = process.env.PDF_OUT_DIR;
    if (pdfDir) fs.writeFileSync(path.join(pdfDir, 'verify-report.pdf'), bytes);
    const pdf2 = await call('GET', `/reports/${r2.report.id}/pdf`, { token: tokenA, raw: true });
    check('insufficient-evidence report also exports', pdf2.status === 200);
    if (pdfDir)
      fs.writeFileSync(
        path.join(pdfDir, 'verify-insufficient.pdf'),
        Buffer.from(await pdf2.arrayBuffer()),
      );
    r = await call('GET', `/reports/${rB.report.id}/pdf`, { token: tokenA });
    check("another user's PDF → 404 (JSON error)", r.status === 404);
    r = await call('GET', `/reports/${r1.report.id}/pdf`);
    check('PDF without token → 401', r.status === 401);

    console.log('\nFeedback');
    const msgs = await ChatMessage.create([
      { owner: userA, session: r1.session._id, role: 'user', content: 'What next?' },
      { owner: userA, session: r1.session._id, role: 'assistant', content: 'Check flow [S1].' },
    ]);
    const fb = (body, token = tokenA) => call('POST', '/feedback', { token, body });
    r = await fb({ targetType: 'report', targetId: r1.report.id, type: 'helpful' });
    check('report feedback → 201', r.status === 201);
    const firstId = r.body.data.feedback.id;
    r = await fb({
      targetType: 'report',
      targetId: r1.report.id,
      type: 'incorrect_diagnosis',
      comment: 'The manual gives 6 L/min, not 8.',
    });
    check(
      'sending again replaces it (one per target)',
      r.status === 200 &&
        r.body.data.feedback.id === firstId &&
        (await Feedback.countDocuments({ owner: userA, report: r1.report._id })) === 1,
    );
    r = await fb({ targetType: 'message', targetId: msgs[1].id, type: 'helpful' });
    check('answer feedback → 201', r.status === 201);
    const msgFeedbackId = r.body.data.feedback.id;
    r = await fb({ targetType: 'message', targetId: msgs[0].id, type: 'helpful' });
    check('feedback on a question → 400', r.status === 400, r.body.message);
    r = await fb({ targetType: 'report', targetId: rB.report.id, type: 'helpful' });
    check("feedback on another user's report → 404", r.status === 404);
    r = await fb({ targetType: 'report', targetId: r1.report.id, type: 'excellent' });
    check('unknown feedback type → 400', r.status === 400);
    r = await fb({ targetType: 'session', targetId: r2.session.id, type: 'missing_documentation' });
    check('session feedback → 201', r.status === 201);
    r = await fb({ targetType: 'report', targetId: r1.report.id, type: 'helpful' }, tokenB);
    check('other user cannot rate it', r.status === 404);

    r = await call('GET', `/reports/${r1.report.id}`, { token: tokenA });
    check(
      'report includes my feedback',
      r.body.data.feedback?.type === 'incorrect_diagnosis' &&
        r.body.data.feedback.comment.includes('6 L/min'),
    );
    r = await call('GET', `/troubleshooting/${r1.session.id}`, { token: tokenA });
    check(
      'session page includes report feedback',
      r.body.data.feedback?.type === 'incorrect_diagnosis',
    );
    r = await call('GET', `/chat/${r1.session.id}`, { token: tokenA });
    check(
      'conversation includes per-answer feedback',
      r.body.data.feedback?.[msgs[1].id]?.type === 'helpful',
    );

    console.log('\nDashboard feedback summary');
    r = await call('GET', '/dashboard/stats', { token: tokenA });
    const s = r.body.data.feedback;
    check(
      'totals by type',
      s.total === 3 &&
        s.byType.helpful === 1 &&
        s.byType.incorrect_diagnosis === 1 &&
        s.byType.missing_documentation === 1,
      JSON.stringify(s.byType),
    );
    check(
      'totals by target',
      s.byTarget.report === 1 && s.byTarget.message === 1 && s.byTarget.session === 1,
    );
    check('helpful rate', Math.abs(s.helpfulRate - 0.333) < 0.001, s.helpfulRate);
    check(
      'latest problems with comment and links',
      s.recentIssues.length === 2 &&
        s.recentIssues.some((i) => i.comment?.includes('6 L/min') && i.reportId === r1.report.id),
    );
    r = await call('DELETE', `/feedback/${msgFeedbackId}`, { token: tokenB });
    check("withdrawing another user's feedback → 404", r.status === 404);
    r = await call('DELETE', `/feedback/${msgFeedbackId}`, { token: tokenA });
    check('withdraw feedback', r.status === 200 && !(await Feedback.findById(msgFeedbackId)));
    r = await call('GET', '/dashboard/stats', { token: tokenB });
    check(
      'other user sees an empty summary',
      r.body.data.feedback.total === 0 && r.body.data.feedback.helpfulRate === null,
    );

    console.log('\nSettings: preferences');
    r = await call('PUT', '/auth/me', {
      token: tokenA,
      body: {
        preferences: { defaultWebSearch: false, preferredCategories: ['pump', 'cnc_machine'] },
      },
    });
    check(
      'preferences saved',
      r.status === 200 &&
        r.body.data.user.preferences.defaultWebSearch === false &&
        r.body.data.user.preferences.preferredCategories.join() === 'pump,cnc_machine',
    );
    r = await call('PUT', '/auth/me', {
      token: tokenA,
      body: { preferences: { preferredCategories: ['spaceship'] } },
    });
    check('unknown category rejected', r.status === 400);
    r = await call('PUT', '/auth/me', {
      token: tokenA,
      body: { name: 'Report User Renamed', jobTitle: 'Engineer' },
    });
    check(
      'profile update keeps preferences',
      r.body.data.user.name === 'Report User Renamed' &&
        r.body.data.user.preferences.defaultWebSearch === false,
    );

    console.log('\nData management: delete history');
    r = await call('DELETE', '/troubleshooting', { token: tokenA, body: {} });
    check('without confirmation → 400', r.status === 400);
    r = await call('DELETE', '/troubleshooting', { token: tokenA, body: { confirm: 'delete' } });
    check('wrong confirmation → 400', r.status === 400);
    const running = await TroubleshootingSession.create({
      owner: userA,
      machineSnapshot: pump,
      problemDescription: 'still running analysis',
      status: 'processing',
    });
    r = await call('DELETE', '/troubleshooting', { token: tokenA, body: { confirm: 'DELETE' } });
    check('refused while an analysis runs → 409', r.status === 409);
    await TroubleshootingSession.updateOne({ _id: running._id }, { status: 'failed' });
    r = await call('DELETE', '/troubleshooting', { token: tokenA, body: { confirm: 'DELETE' } });
    check(
      'deletes sessions, reports, messages and feedback',
      r.status === 200 &&
        r.body.data.deletedSessions === 3 &&
        r.body.data.deletedReports === 2 &&
        r.body.data.deletedMessages === 2 &&
        r.body.data.deletedFeedback === 2,
      JSON.stringify(r.body.data),
    );
    check(
      "other user's history untouched",
      (await TroubleshootingReport.countDocuments({ owner: userB })) === 1 &&
        (await TroubleshootingSession.countDocuments({ owner: userB })) === 1,
    );

    console.log('\nData management: delete all documents');
    const form = new FormData();
    form.append(
      'file',
      new Blob([fs.readFileSync(path.join(SAMPLES, VORTEX))], { type: 'application/pdf' }),
      VORTEX,
    );
    form.append('docType', 'manual');
    r = await call('POST', '/documents/upload', { token: tokenA, form });
    const docId = r.body.data.document.id;
    const filePath = (await Document.findById(docId)).storagePath;
    r = await call('DELETE', '/documents', { token: tokenA, body: { confirm: 'DELETE' } });
    check('refused while a document is processing → 409', r.status === 409, r.body.message);
    for (let i = 0; i < 240 && (await Document.findById(docId)).status !== 'indexed'; i += 1) {
      await sleep(500);
    }
    const before = await aiClient.get('/internal/debug/chunks', {
      query: { userId: userA, documentId: docId, limit: 5 },
    });
    r = await call('DELETE', '/documents', { token: tokenA, body: {} });
    check('without confirmation → 400', r.status === 400);
    r = await call('DELETE', '/documents', { token: tokenA, body: { confirm: 'DELETE' } });
    check(
      'deletes documents and index entries',
      r.status === 200 && r.body.data.deletedDocuments === 1 && r.body.data.deletedChunks > 0,
      `${r.status} ${r.body.message} ${JSON.stringify(r.body.data)}`,
    );
    const after = await aiClient.get('/internal/debug/chunks', {
      query: { userId: userA, documentId: docId, limit: 5 },
    });
    check(
      'search index is empty for the document',
      (before.total ?? before.chunks?.length) > 0 && (after.total ?? after.chunks?.length) === 0,
      `${before.total ?? before.chunks?.length} → ${after.total ?? after.chunks?.length}`,
    );
    check('file removed from storage', !fs.existsSync(filePath));
    check('no documents left', (await Document.countDocuments({ owner: userA })) === 0);
  } finally {
    await cleanup();
    server.close();
    await disconnectDB();
  }

  console.log(
    failures ? `\n${failures} check(s) FAILED` : '\nAll report, feedback & settings checks passed',
  );
  process.exit(failures ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await cleanup().catch(() => {});
  process.exit(1);
});
