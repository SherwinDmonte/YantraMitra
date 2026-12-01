/**
 * End-to-end verification of the troubleshooting engine:
 *   POST /api/troubleshooting -> background runner -> AI service /internal/report
 *   (hybrid retrieval + optional web + Gemini + citation validation) -> MongoDB.
 *
 * Cases: knowledge-base evidence, no evidence (must express uncertainty), web search
 * enabled, validation / ownership errors, retry, restart recovery, and hallucination
 * checks (every citation maps to a supplied source; sources map to real documents/URLs).
 *
 * Requires the AI service on 127.0.0.1:8000 with GEMINI_API_KEY set. Uses about 4-5
 * Gemini requests and at most a few Tavily searches. Deletes everything it creates.
 *
 * Usage (from server/):  npm run verify:troubleshooting
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import config from '../src/config/env.js';
import {
  Document,
  Machine,
  TroubleshootingReport,
  TroubleshootingSession,
  User,
} from '../src/models/index.js';
import aiClient from '../src/services/aiClient.js';
import { recoverInterruptedSessions } from '../src/services/troubleshootingRunner.js';

const SAMPLES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../docs/sample-manuals',
);
const VORTEX = 'vortex-vl200-lathe-operator-manual.pdf';
const stamp = Date.now();
const emails = [`verify-t1-${stamp}@yantramitra.test`, `verify-t2-${stamp}@yantramitra.test`];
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
      Document.deleteMany({ owner: u._id }),
      Machine.deleteMany({ owner: u._id }),
      TroubleshootingReport.deleteMany({ owner: u._id }),
      TroubleshootingSession.deleteMany({ owner: u._id }),
    ]);
    fs.rmSync(path.join(config.uploads.dir, String(u._id)), { recursive: true, force: true });
  }
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
}

/** Every finding citation must be one of the report's sources (no invented ids). */
function citationsValid(report) {
  const ids = new Set(report.sources.map((s) => s.sourceId));
  const findings = [
    ...report.possibleCauses,
    ...report.diagnosticSteps,
    ...report.correctiveActions,
  ];
  const cited = findings.flatMap((f) => f.citations);
  const evidence = report.supportingEvidence.map((e) => e.sourceId);
  return [...cited, ...evidence].every((id) => ids.has(id));
}

async function main() {
  await connectDB();
  const health = await aiClient.health();
  if (!health.reachable) {
    console.error('The AI service is not running on', config.aiService.url);
    process.exit(1);
  }
  const server = app.listen(config.port); // real port: the AI service reports progress to it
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
  /** Poll a session until it finishes; records every stage seen on the way. */
  const waitForSession = async (token, id, timeoutMs = 360000) => {
    const stages = [];
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const r = await call('GET', `/troubleshooting/${id}`, { token });
      const s = r.body.data?.session;
      if (s && stages.at(-1) !== s.stage) stages.push(s.stage);
      if (['completed', 'failed'].includes(s?.status)) return { ...r.body.data, stages };
      await sleep(700);
    }
    return { stages, session: null, report: null };
  };

  try {
    const [a, b] = await Promise.all(
      emails.map((email, i) =>
        call('POST', '/auth/register', {
          body: { name: `Troubleshoot User ${i + 1}`, email, password: 'Passw0rd123' },
        }),
      ),
    );
    const tokenA = a.body.data.token;
    const tokenB = b.body.data.token;

    const m = await call('POST', '/machines', {
      token: tokenA,
      body: {
        category: 'cnc_machine',
        manufacturer: 'Vortex',
        model: 'VL-200',
        operatingConditions: 'Two shifts, 32 °C shop',
      },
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

    console.log('\nValidation, ownership and authentication');
    r = await call('POST', '/troubleshooting', {
      body: { machineId, problemDescription: 'spindle hot' },
    });
    check('no token → 401', r.status === 401);
    r = await call('POST', '/troubleshooting', {
      token: tokenA,
      body: { machineId, problemDescription: 'hot' },
    });
    check('too-short description → 400', r.status === 400);
    r = await call('POST', '/troubleshooting', {
      token: tokenA,
      body: {
        machineId,
        machine: { category: 'pump', manufacturer: 'X', model: 'Y' },
        problemDescription: 'Spindle overheats',
      },
    });
    check('both saved machine and typed machine → 400', r.status === 400);
    r = await call('POST', '/troubleshooting', {
      token: tokenB,
      body: { machineId, problemDescription: 'Spindle overheats' },
    });
    check("another user's machine → 404", r.status === 404);
    r = await call('POST', '/troubleshooting', {
      token: tokenA,
      body: {
        machineId,
        problemDescription: 'Spindle overheats',
        documentIds: ['0123456789abcdef01234567'],
      },
    });
    check('unknown document id → 404', r.status === 404);
    // The upload is probably still indexing at this point.
    const docNow = await Document.findById(docId);
    if (docNow.status !== 'indexed') {
      r = await call('POST', '/troubleshooting', {
        token: tokenA,
        body: { machineId, problemDescription: 'Spindle overheats', documentIds: [docId] },
      });
      check('document not indexed yet → 400', r.status === 400, r.body.message);
    }
    for (let i = 0; i < 240 && (await Document.findById(docId)).status !== 'indexed'; i += 1) {
      await sleep(500);
    }

    console.log('\nCase 1: knowledge-base evidence (saved machine, error code, no web)');
    r = await call('POST', '/troubleshooting', {
      token: tokenA,
      body: {
        machineId,
        errorCode: 'ALM-2104',
        problemDescription: 'Spindle overheats after about 20 minutes of heavy machining',
        symptoms: ['burning smell', 'spindle temperature alarm'],
        useWebSearch: false,
        documentIds: [docId],
      },
    });
    check('create → 202 with a pending session', r.status === 202, r.body.message);
    const s1 = r.body.data.session;
    check(
      'snapshot copied from the saved machine',
      s1.machineSnapshot.model === 'VL-200' &&
        s1.machineSnapshot.operatingConditions === 'Two shifts, 32 °C shop',
    );
    check('title built from code and description', s1.title.startsWith('ALM-2104 - Spindle'));
    let done = await waitForSession(tokenA, s1.id);
    check('session completed', done.session?.status === 'completed', done.session?.statusMessage);
    check(
      'progress stages reported while processing',
      done.stages.some((st) => ['retrieving', 'ranking', 'generating', 'validating'].includes(st)),
      done.stages.join(' > '),
    );
    let rep = done.report;
    check('report saved and linked', Boolean(rep) && done.session.report === rep.id);
    if (rep) {
      check(
        'all 11 sections present',
        [
          rep.problemSummary,
          rep.machineInformation,
          rep.reportedSymptoms,
          rep.errorCodeAnalysis,
          rep.possibleCauses,
          rep.supportingEvidence,
          rep.diagnosticSteps,
          rep.correctiveActions,
          rep.safetyPrecautions,
          rep.sources,
          rep.confidence,
        ].every((v) => v !== undefined && v !== null) && rep.safetyPrecautions.length > 0,
      );
      check(
        'sources are the uploaded document (S1…) with page numbers',
        rep.sources.length > 0 &&
          rep.sources.every(
            (s) => s.origin === 'knowledge_base' && s.document === docId && s.pageStart >= 1,
          ),
      );
      check('hallucination check: every citation maps to a source', citationsValid(rep));
      const cited = rep.possibleCauses.filter((c) => c.citations.length).length;
      check('possible causes are cited from the manual', cited > 0, `${cited} cited`);
      check(
        'error code analysis mentions the documented alarm',
        /2104/.test(rep.errorCodeAnalysis ?? '') &&
          /overtemperature|temperature/i.test(rep.errorCodeAnalysis ?? ''),
      );
      check(
        'confidence and evidence quality computed',
        ['low', 'medium', 'high'].includes(rep.confidence.level) &&
          rep.evidenceQuality.knowledgeBaseSources === 1,
        `${rep.confidence.level} ${rep.confidence.score}`,
      );
      check(
        'validation statistics stored',
        typeof rep.generation?.retrievalStats?.validation?.inventedCitationsRemoved === 'number',
        JSON.stringify(rep.generation?.retrievalStats?.validation),
      );
    }

    console.log('\nCase 2: no evidence (typed machine, no documents, no web)');
    r = await call('POST', '/troubleshooting', {
      token: tokenB,
      body: {
        machine: { category: 'generator', manufacturer: 'Nordwind', model: 'NX-9' },
        problemDescription: 'Generator output voltage fluctuates under light load',
        symptoms: ['lights flicker'],
        useWebSearch: false,
      },
    });
    check('create → 202', r.status === 202);
    done = await waitForSession(tokenB, r.body.data.session.id);
    rep = done.report;
    check('session completed', done.session?.status === 'completed', done.session?.statusMessage);
    if (rep) {
      check('no sources', rep.sources.length === 0);
      check('insufficient evidence flagged', rep.evidenceQuality.insufficientEvidence === true);
      check(
        'confidence is low (≤ 0.2)',
        rep.confidence.level === 'low' && rep.confidence.score <= 0.2,
      );
      const findings = [...rep.possibleCauses, ...rep.diagnosticSteps, ...rep.correctiveActions];
      check(
        'every finding is "requires verification" with no citations',
        findings.length > 0 &&
          findings.every((f) => f.evidenceType === 'requires_verification' && !f.citations.length),
      );
      check('safety precautions still given', rep.safetyPrecautions.length > 0);
    }

    console.log('\nCase 3: web search enabled (typed machine, no documents)');
    r = await call('POST', '/troubleshooting', {
      token: tokenB,
      body: {
        machine: { category: 'industrial_robot', manufacturer: 'ABB', model: 'IRB 14000' },
        problemDescription: 'How do I update the revolution counters after replacing the battery?',
        useWebSearch: true,
      },
    });
    done = await waitForSession(tokenB, r.body.data.session.id);
    rep = done.report;
    check('session completed', done.session?.status === 'completed', done.session?.statusMessage);
    if (rep) {
      const web = rep.sources.filter((s) => s.origin === 'web');
      if (web.length) {
        check(
          'web sources carry URL, publisher and retrieval time',
          web.every((s) => /^https?:\/\//.test(s.url) && s.publisher && s.retrievedAt),
        );
        check(
          'official sources found',
          web.some((s) => s.isOfficial),
        );
        check('hallucination check: every citation maps to a source', citationsValid(rep));
      } else {
        console.log('  INFO  no web sources (Tavily not configured or nothing found)');
      }
    }

    console.log('\nList, ownership, retry and restart recovery');
    r = await call('GET', '/troubleshooting?limit=5', { token: tokenA });
    check(
      'list returns own sessions with report confidence',
      r.status === 200 &&
        r.body.data.sessions.length === 1 &&
        Boolean(r.body.data.sessions[0].report?.confidence?.level),
    );
    r = await call('GET', `/troubleshooting/${s1.id}`, { token: tokenB });
    check("another user's session → 404", r.status === 404);
    r = await call('POST', `/troubleshooting/${s1.id}/retry`, { token: tokenA });
    check('retrying a completed session → 409', r.status === 409);

    await TroubleshootingSession.updateOne(
      { _id: s1.id },
      { status: 'failed', failureCode: 'llm_unavailable', statusMessage: 'busy' },
    );
    r = await call('POST', `/troubleshooting/${s1.id}/retry`, { token: tokenA });
    check('retry of a failed session → 202', r.status === 202);
    done = await waitForSession(tokenA, s1.id);
    check('retried session completes', done.session?.status === 'completed');
    check(
      'retry replaced the old report (one report per session)',
      (await TroubleshootingReport.countDocuments({ session: s1.id })) === 1,
    );

    const stale = await TroubleshootingSession.create({
      owner: a.body.data.user.id,
      machineSnapshot: { category: 'pump', manufacturer: 'X', model: 'Y' },
      problemDescription: 'stale processing session',
      status: 'processing',
      stage: 'generating',
    });
    await recoverInterruptedSessions();
    const recovered = await TroubleshootingSession.findById(stale.id);
    check(
      'sessions interrupted by a restart are marked failed (retryable)',
      recovered.status === 'failed' && recovered.failureCode === 'interrupted',
    );
  } finally {
    await cleanup();
    server.close();
    await disconnectDB();
  }

  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll troubleshooting checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await cleanup().catch(() => {});
  process.exit(1);
});
