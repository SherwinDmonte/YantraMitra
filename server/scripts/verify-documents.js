/**
 * End-to-end verification of the knowledge-base pipeline:
 *   Express upload → AI service ingestion (real PDF extraction + BGE embeddings)
 *   → ChromaDB + BM25 → status callback → MongoDB, plus delete / re-index.
 *
 * Requires the AI service to be running on 127.0.0.1:8000. Uses the synthetic
 * manuals in docs/sample-manuals and deletes everything it creates.
 *
 * Usage (from server/):  npm run verify:documents
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import config from '../src/config/env.js';
import { Document, Machine, User } from '../src/models/index.js';
import aiClient from '../src/services/aiClient.js';

const SAMPLES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../docs/sample-manuals',
);
const VORTEX = 'vortex-vl200-lathe-operator-manual.pdf';
const AQUAFLOW = 'aquaflow-cp50-pump-service-guide.pdf';
const stamp = Date.now();
const emails = [`verify-d1-${stamp}@yantramitra.test`, `verify-d2-${stamp}@yantramitra.test`];
let failures = 0;

function check(label, condition, extra = '') {
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`);
  if (!condition) failures += 1;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function countUploads(userId) {
  const dir = path.join(config.uploads.dir, String(userId));
  return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
}

async function cleanup() {
  const users = await User.find({ email: { $in: emails } }).select('_id');
  for (const u of users) {
    const docs = await Document.find({ owner: u._id });
    for (const d of docs) {
      await aiClient
        .delete(`/internal/documents/${d.id}`, { query: { userId: String(u._id) } })
        .catch(() => {});
    }
    await Document.deleteMany({ owner: u._id });
    await Machine.deleteMany({ owner: u._id });
    fs.rmSync(path.join(config.uploads.dir, String(u._id)), { recursive: true, force: true });
  }
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
}

async function main() {
  await connectDB();
  await Document.syncIndexes();
  const server = app.listen(config.port); // real port: the AI service calls back to it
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
  const upload = (token, file, fields = {}, { name = file, type = 'application/pdf' } = {}) => {
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(path.join(SAMPLES, file))], { type }), name);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return call('POST', '/documents/upload', { token, form });
  };
  const waitFor = async (token, id, timeoutMs = 120000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const r = await call('GET', `/documents/${id}`, { token });
      if (['indexed', 'failed'].includes(r.body.data?.document?.status))
        return r.body.data.document;
      await sleep(500);
    }
    return null;
  };
  const storedChunks = (userId, documentId) =>
    aiClient.get('/internal/debug/chunks', { query: { userId, documentId, limit: 200 } });

  try {
    const [a, b] = await Promise.all(
      emails.map((email, i) =>
        call('POST', '/auth/register', {
          body: { name: `Doc User ${i + 1}`, email, password: 'Passw0rd123' },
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

    console.log('\nUpload & ingestion (real PDF extraction + BGE embeddings)');
    let r = await upload(tokenA, VORTEX, {
      docType: 'manual',
      machine: machineId,
      revision: 'Rev C',
    });
    check(
      'upload → 201, queued for processing',
      r.status === 201 && r.body.data.processing.queued === true,
      r.body.message,
    );
    const docId = r.body.data.document.id;
    check(
      'machine details filled in (manufacturer/model/category)',
      r.body.data.document.manufacturer === 'Vortex' &&
        r.body.data.document.category === 'cnc_machine',
    );
    check('storage path never exposed', !('storagePath' in r.body.data.document));
    check(
      'title defaults from file name',
      /vortex vl200 lathe operator manual/i.test(r.body.data.document.title),
    );

    const t0 = Date.now();
    const indexed = await waitFor(tokenA, docId);
    check(
      'status callback marks document indexed',
      indexed?.status === 'indexed',
      `${((Date.now() - t0) / 1000).toFixed(1)}s, ${indexed?.chunkCount} chunks, ${indexed?.pageCount} pages`,
    );
    const stored = await storedChunks(userA, docId);
    check(
      'ChromaDB holds exactly chunkCount chunks',
      stored.total === indexed.chunkCount && stored.total > 0,
    );
    const meta = stored.chunks[0].metadata;
    check(
      'chunk metadata: owner, machine, revision, pages',
      meta.user_id === userA &&
        meta.machine_id === machineId &&
        meta.revision === 'Rev C' &&
        meta.page_start >= 1,
    );
    check(
      'error codes tagged on chunks',
      stored.chunks.some((c) => c.metadata.error_codes.includes('|ALM2104|')),
    );

    console.log('\nValidation & duplicates');
    const before = countUploads(userA);
    r = await upload(tokenA, VORTEX);
    check(
      'same file again → 409 duplicate',
      r.status === 409 && /already been uploaded/.test(r.body.message),
    );
    r = await upload(tokenA, 'not-really-a.pdf');
    check(
      'fake PDF (bad signature) → 400',
      r.status === 400 && r.body.message === 'The file is not a valid PDF',
    );
    r = await upload(tokenA, VORTEX, {}, { name: 'manual.txt', type: 'text/plain' });
    check('non-PDF type/extension → 400', r.status === 400 && /Only PDF/.test(r.body.message));
    r = await upload(tokenA, AQUAFLOW, { docType: 'novel' });
    check(
      'invalid metadata → 400',
      r.status === 400 && r.body.details?.some((d) => d.field === 'docType'),
    );
    r = await upload(tokenA, AQUAFLOW, { machine: '64b7f0000000000000000000' });
    check("someone else's / unknown machine → 404", r.status === 404);
    check(
      'rejected uploads leave no files behind',
      countUploads(userA) === before,
      `${countUploads(userA)} file(s)`,
    );
    r = await call('POST', '/documents/upload', { token: tokenA, form: new FormData() });
    check('missing file → 400', r.status === 400);

    console.log('\nUnreadable PDF');
    r = await upload(tokenA, 'scanned-manual-no-text.pdf', { title: 'Scanned manual' });
    const scanned = await waitFor(tokenA, r.body.data.document.id);
    check(
      'scanned PDF → failed with clear reason',
      scanned?.status === 'failed' && /scanned/i.test(scanned.processingError),
      scanned?.processingError,
    );

    console.log('\nRevisions, list & stats');
    r = await upload(tokenA, AQUAFLOW, {
      previousRevision: docId,
      revision: 'Rev D',
      title: 'Newer revision test',
    });
    const revId = r.body.data.document.id;
    await waitFor(tokenA, revId);
    r = await call('GET', `/documents/${docId}`, { token: tokenA });
    check('older document lists its newer revision', r.body.data.newerRevisions?.[0]?.id === revId);
    r = await call('GET', '/documents?status=indexed', { token: tokenA });
    check('list filter by status', r.body.data.documents.length === 2);
    r = await call('GET', '/documents?search=vortex', { token: tokenA });
    check('list search', r.body.data.documents.length === 1);
    r = await call('GET', '/documents/stats', { token: tokenA });
    check(
      'stats: 3 documents, 2 indexed, 1 failed',
      r.body.data.totals.documents === 3 &&
        r.body.data.byStatus.indexed === 2 &&
        r.body.data.byStatus.failed === 1,
    );

    console.log('\nOwnership');
    for (const [method, p] of [
      ['GET', `/documents/${docId}`],
      ['DELETE', `/documents/${docId}`],
      ['POST', `/documents/${docId}/reindex`],
    ]) {
      r = await call(method, p, { token: tokenB });
      check(`user B ${method} ${p.replace(docId, ':id')} → 404`, r.status === 404);
    }
    r = await call('GET', '/documents', { token: tokenB });
    check("user B's list is empty", r.body.data.pagination.total === 0);

    console.log('\nInternal callback security');
    r = await call('POST', `/internal/documents/${docId}/status`, {
      body: { documentId: docId, status: 'failed' },
    });
    check('callback without internal key → 401', r.status === 401);

    console.log('\nRe-index');
    r = await call('POST', `/documents/${docId}/reindex`, { token: tokenA });
    check('re-index → 202', r.status === 202 && r.body.data.processing.queued);
    r = await call('POST', `/documents/${docId}/reindex`, { token: tokenA });
    check('re-index while queued → 409', r.status === 409);
    const reindexed = await waitFor(tokenA, docId);
    const after = await storedChunks(userA, docId);
    check(
      're-index replaces chunks (no orphans)',
      reindexed.status === 'indexed' && after.total === indexed.chunkCount,
      `${after.total} chunks`,
    );

    console.log('\nDelete');
    const filePath = (await Document.findById(docId)).storagePath;
    r = await call('DELETE', `/documents/${docId}`, { token: tokenA });
    check(
      'delete → 200 with removed chunk count',
      r.status === 200 && r.body.data.deletedChunks === indexed.chunkCount,
    );
    check('vectors removed from ChromaDB', (await storedChunks(userA, docId)).total === 0);
    check('file removed from disk', !fs.existsSync(filePath));
    check('record removed from MongoDB', !(await Document.exists({ _id: docId })));
    r = await call('GET', `/documents/${revId}`, { token: tokenA });
    check(
      'newer revision kept, link cleared',
      r.status === 200 && !r.body.data.document.previousRevision,
    );
  } finally {
    await cleanup();
    console.log('\n  (temporary users, documents, files and vectors deleted)');
    server.close();
    await disconnectDB();
  }

  console.log(
    failures === 0 ? '\nALL DOCUMENT PIPELINE CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await cleanup().catch(() => {});
  process.exit(1);
});
