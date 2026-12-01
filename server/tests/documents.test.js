import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

import { INTERNAL_KEY } from './helpers/fakeAi.js';
import { SAMPLES, startTestApp } from './helpers/app.js';

let t;
let a;
let b;
const VORTEX = path.join(SAMPLES, 'vortex-vl200-lathe-operator-manual.pdf');
const AQUAFLOW = path.join(SAMPLES, 'aquaflow-cp50-pump-service-guide.pdf');
const FAKE_PDF = path.join(SAMPLES, 'not-really-a.pdf');

before(async () => {
  t = await startTestApp();
  a = await t.register('Doc Owner');
  b = await t.register('Other User');
});
after(() => t.stop());

const upload = (user, file, fields = {}) => {
  const req = t.api.post('/api/documents/upload').set(user.auth);
  for (const [k, v] of Object.entries(fields)) req.field(k, v);
  return file ? req.attach('file', file) : req;
};
const callback = (id, body, key = INTERNAL_KEY) =>
  t.api
    .post(`/api/internal/documents/${id}/status`)
    .set('X-Internal-API-Key', key)
    .send({ documentId: id, ...body });

describe('upload', () => {
  let docId;

  test('a real PDF is stored and queued for indexing', async () => {
    const res = await upload(a, VORTEX, { docType: 'manual', manufacturer: 'Vortex' }).expect(201);
    const doc = res.body.data.document;
    docId = doc.id;
    assert.equal(doc.status, 'queued');
    assert.equal(doc.storagePath, undefined); // server paths are never sent to the browser
    assert.ok(fs.existsSync(path.join(t.uploads, a.user.id)));
    const [ingest] = t.ai.callsTo('POST /internal/ingest');
    assert.equal(ingest.body.documentId, docId);
    assert.equal(ingest.body.userId, a.user.id);
    assert.ok(!path.isAbsolute(ingest.body.filePath)); // relative to the shared upload folder
  });

  test('rejects missing files, fake PDFs, duplicates and bad metadata', async () => {
    const none = await upload(a, null, { docType: 'manual' }).expect(400);
    assert.equal(none.body.details[0].field, 'file');
    const fake = await upload(a, FAKE_PDF).expect(400);
    assert.match(fake.body.message, /not a valid PDF/);
    const dup = await upload(a, VORTEX).expect(409);
    assert.match(dup.body.message, /already been uploaded/);
    await upload(a, AQUAFLOW, { docType: 'novel' }).expect(400);
    await upload(a, AQUAFLOW, { uploader: 'x' }).expect(400); // unknown field
    // Rejected uploads leave no stray files behind.
    assert.equal(fs.readdirSync(path.join(t.uploads, a.user.id)).length, 1);
  });

  test("another user's machine cannot be attached", async () => {
    const m = await t.api
      .post('/api/machines')
      .set(b.auth)
      .send({ category: 'pump', manufacturer: 'Aqua', model: 'CP-50' })
      .expect(201);
    await upload(a, AQUAFLOW, { machine: m.body.data.machine.id }).expect(404);
  });

  test('the same file may be uploaded by a different user', async () => {
    await upload(b, VORTEX).expect(201);
  });

  test('status callbacks need the internal key and update the document', async () => {
    await callback(
      docId,
      { status: 'indexed', chunkCount: 9, pageCount: 2 },
      'x'.repeat(40),
    ).expect(401);
    await t.api
      .post(`/api/internal/documents/${docId}/status`)
      .send({ documentId: docId, status: 'indexed' })
      .expect(401);
    await callback(docId, { status: 'processing', stage: 'embedding' }).expect(200);
    let doc = (await t.api.get(`/api/documents/${docId}`).set(a.auth).expect(200)).body.data
      .document;
    assert.equal(doc.status, 'processing');
    assert.equal(doc.processingStage, 'embedding');
    await callback(docId, { status: 'indexed', chunkCount: 9, pageCount: 2 }).expect(200);
    doc = (await t.api.get(`/api/documents/${docId}`).set(a.auth).expect(200)).body.data.document;
    assert.equal(doc.status, 'indexed');
    assert.equal(doc.chunkCount, 9);
    assert.equal(doc.processingStage, undefined);
  });
});

describe('list, stats, ownership and delete', () => {
  test('list and stats are per user', async () => {
    const list = await t.api.get('/api/documents?status=indexed').set(a.auth).expect(200);
    assert.equal(list.body.data.documents.length, 1);
    const stats = await t.api.get('/api/documents/stats').set(a.auth).expect(200);
    assert.equal(stats.body.data.totals.documents, 1);
    assert.equal(stats.body.data.byStatus.indexed, 1);
    const other = await t.api.get('/api/documents?status=indexed').set(b.auth).expect(200);
    assert.equal(other.body.data.documents.length, 0);
  });

  test("another user's document is invisible", async () => {
    const [doc] = (await t.api.get('/api/documents').set(a.auth)).body.data.documents;
    await t.api.get(`/api/documents/${doc.id}`).set(b.auth).expect(404);
    await t.api.delete(`/api/documents/${doc.id}`).set(b.auth).expect(404);
    await t.api.post(`/api/documents/${doc.id}/reindex`).set(b.auth).expect(404);
  });

  test('delete removes the file, the record and the index entries', async () => {
    const [doc] = (await t.api.get('/api/documents').set(a.auth)).body.data.documents;
    const stored = await t.models.Document.findById(doc.id);
    t.ai.reset();
    const res = await t.api.delete(`/api/documents/${doc.id}`).set(a.auth).expect(200);
    assert.equal(res.body.data.deletedChunks, 7);
    assert.equal(t.ai.calls[0].key, `DELETE /internal/documents/${doc.id}`);
    assert.equal(t.ai.calls[0].query.userId, a.user.id);
    assert.ok(!fs.existsSync(stored.storagePath));
    assert.equal(await t.models.Document.countDocuments({ owner: a.user.id }), 0);
  });

  test('delete all needs a typed confirmation and is refused while processing', async () => {
    const up = await upload(a, AQUAFLOW).expect(201);
    await t.api.delete('/api/documents').set(a.auth).send({}).expect(400);
    await t.api.delete('/api/documents').set(a.auth).send({ confirm: 'DELETE' }).expect(409);
    await callback(up.body.data.document.id, { status: 'indexed', chunkCount: 3 }).expect(200);
    const res = await t.api
      .delete('/api/documents')
      .set(a.auth)
      .send({ confirm: 'DELETE' })
      .expect(200);
    assert.equal(res.body.data.deletedDocuments, 1);
    assert.equal(await t.models.Document.countDocuments({ owner: b.user.id }), 1); // untouched
  });

  test('an AI-service outage marks the upload failed with a clear reason', async () => {
    t.ai.override('POST /internal/ingest', () => [
      503,
      { success: false, error: { message: 'down' } },
    ]);
    const res = await upload(a, VORTEX).expect(201);
    assert.equal(res.body.data.processing.queued, false);
    const doc = await t.models.Document.findById(res.body.data.document.id);
    assert.equal(doc.status, 'failed');
    assert.ok(doc.processingError);
    t.ai.reset();
  });
});
