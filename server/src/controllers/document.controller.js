import path from 'node:path';

import mongoose from 'mongoose';

import config from '../config/env.js';
import { hasPdfSignature, removeFile, sha256File } from '../middleware/upload.js';
import { Document, Machine } from '../models/index.js';
import aiClient from '../services/aiClient.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { escapeRegex, paginationMeta } from '../utils/query.js';
import { sendSuccess } from '../utils/response.js';

/** Path of a stored file relative to UPLOAD_DIR, with forward slashes (sent to the AI service). */
const relativeUploadPath = (absolute) =>
  path.relative(config.uploads.dir, absolute).split(path.sep).join('/');

const titleFromFilename = (name) =>
  path
    .basename(name, path.extname(name))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200) || 'Untitled document';

/**
 * Ask the AI service to (re)index a document. If the service is down the document
 * is marked failed with a clear message, so the user can re-index later.
 */
async function queueIngestion(doc, { replaceExisting = false } = {}) {
  try {
    await aiClient.post(
      '/internal/ingest',
      {
        documentId: doc.id,
        userId: doc.owner.toString(),
        filePath: relativeUploadPath(doc.storagePath),
        title: doc.title,
        docType: doc.docType,
        manufacturer: doc.manufacturer,
        model: doc.model,
        category: doc.category,
        revision: doc.revision,
        machineId: doc.machine?.toString(),
        sourceType: doc.sourceType,
        isOfficialSource: doc.isOfficialSource,
        replaceExisting,
      },
      { timeout: 15000 },
    );
    return { queued: true };
  } catch (err) {
    doc.status = 'failed';
    doc.processingStage = undefined;
    doc.processingError =
      err.statusCode === 503 || err.statusCode === 504
        ? 'The AI service was not available. Start it and re-index this document.'
        : `Could not queue processing: ${err.message}`;
    await doc.save();
    return { queued: false, error: doc.processingError };
  }
}

const STALE_AFTER_MS = 2 * 60 * 1000;

/**
 * Documents can get stuck in queued/processing if the AI service restarted mid-job.
 * For any that have not changed in a while, ask the AI service; if it no longer
 * knows the job, mark the document failed so the user can re-index it.
 */
async function reconcileStuckDocuments(owner) {
  const stuck = await Document.find({
    owner,
    status: { $in: ['queued', 'processing'] },
    updatedAt: { $lt: new Date(Date.now() - STALE_AFTER_MS) },
  }).limit(20);

  for (const doc of stuck) {
    try {
      const { job } = await aiClient.get(`/internal/documents/${doc.id}/status`, {
        timeout: 3000,
        retry: false,
      });
      if (job.status !== doc.status) {
        doc.status = job.status;
        if (job.status === 'indexed')
          Object.assign(doc, {
            chunkCount: job.chunkCount,
            pageCount: job.pageCount,
            indexedAt: new Date(),
          });
        if (job.status === 'failed') doc.processingError = job.error ?? 'Processing failed';
        doc.processingStage = undefined;
        await doc.save();
      }
    } catch (err) {
      if (err.statusCode === 404) {
        doc.status = 'failed';
        doc.processingStage = undefined;
        doc.processingError =
          'Processing was interrupted (the AI service restarted). Re-index this document.';
        await doc.save();
      }
      // AI service unreachable: leave as is and try again next time.
    }
  }
}

/** POST /api/documents/upload (multipart: file + metadata fields) */
export async function uploadDocument(req, res) {
  const file = req.file;
  if (!file) {
    throw ApiError.badRequest('A PDF file is required', [
      { field: 'file', message: 'Choose a PDF file to upload' },
    ]);
  }

  try {
    if (!(await hasPdfSignature(file.path))) {
      throw ApiError.badRequest('The file is not a valid PDF', [
        { field: 'file', message: 'The file is not a valid PDF' },
      ]);
    }

    const owner = req.user._id;
    const body = req.body;

    let machine = null;
    if (body.machine)
      machine = await findOwnedOr404(Machine, body.machine, owner, { label: 'Machine' });
    if (body.previousRevision) {
      await findOwnedOr404(Document, body.previousRevision, owner, { label: 'Previous revision' });
    }

    const checksum = await sha256File(file.path);
    const duplicate = await Document.findOne({ owner, checksum }).select('title');
    if (duplicate) {
      throw new ApiError(409, `This file has already been uploaded as "${duplicate.title}"`, [
        { field: 'file', message: 'Duplicate of an existing document', documentId: duplicate.id },
      ]);
    }

    const doc = await Document.create({
      owner,
      machine: machine?._id,
      title: body.title || titleFromFilename(file.originalname),
      originalName: file.originalname.slice(0, 255),
      storagePath: file.path,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      checksum,
      docType: body.docType,
      // Machine details fill in anything the user left blank.
      manufacturer: body.manufacturer ?? machine?.manufacturer,
      model: body.model ?? machine?.model,
      category: body.category ?? machine?.category,
      revision: body.revision,
      previousRevision: body.previousRevision,
      publisher: body.publisher,
      sourceType: 'upload',
      status: 'queued',
    });

    const result = await queueIngestion(doc);
    return sendSuccess(
      res,
      { document: doc, processing: result },
      {
        status: 201,
        message: result.queued
          ? 'Document uploaded and queued for processing'
          : 'Document uploaded, but processing could not start',
      },
    );
  } catch (err) {
    await removeFile(file.path); // never leave orphaned files behind
    if (err?.code === 11000) throw ApiError.conflict('This file has already been uploaded');
    throw err;
  }
}

/** GET /api/documents?page&limit&status&docType&machine&search */
export async function listDocuments(req, res) {
  const { page, limit, status, docType, machine, search } = req.validated.query;
  await reconcileStuckDocuments(req.user._id);
  const filter = { owner: req.user._id };
  if (status) filter.status = status;
  if (docType) filter.docType = docType;
  if (machine) filter.machine = machine;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { title: rx },
      { originalName: rx },
      { manufacturer: rx },
      { model: rx },
      { revision: rx },
    ];
  }

  const [documents, total] = await Promise.all([
    Document.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('machine', 'name manufacturer model'),
    Document.countDocuments(filter),
  ]);
  return sendSuccess(res, { documents, pagination: paginationMeta({ page, limit, total }) });
}

/** GET /api/documents/stats — knowledge-base overview */
export async function documentStats(req, res) {
  const owner = req.user._id;
  await reconcileStuckDocuments(owner);
  const [byStatus, byType, byManufacturer, totals] = await Promise.all([
    Document.aggregate([{ $match: { owner } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Document.aggregate([
      { $match: { owner } },
      { $group: { _id: '$docType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Document.aggregate([
      { $match: { owner, manufacturer: { $exists: true, $ne: null } } },
      { $group: { _id: '$manufacturer', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    Document.aggregate([
      { $match: { owner } },
      {
        $group: {
          _id: null,
          documents: { $sum: 1 },
          chunks: { $sum: '$chunkCount' },
          pages: { $sum: { $ifNull: ['$pageCount', 0] } },
          bytes: { $sum: { $ifNull: ['$sizeBytes', 0] } },
        },
      },
    ]),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const sums = { ...(totals[0] ?? {}) };
  delete sums._id;
  return sendSuccess(res, {
    totals: { documents: 0, chunks: 0, pages: 0, bytes: 0, ...sums },
    byStatus: { queued: 0, processing: 0, indexed: 0, failed: 0, ...status },
    byType: byType.map((t) => ({ docType: t._id, count: t.count })),
    byManufacturer: byManufacturer.map((m) => ({ manufacturer: m._id, count: m.count })),
  });
}

/** GET /api/documents/:id */
export async function getDocument(req, res) {
  const doc = await findOwnedOr404(Document, req.params.id, req.user._id, { label: 'Document' });
  await doc.populate([
    { path: 'machine', select: 'name manufacturer model category' },
    { path: 'previousRevision', select: 'title revision createdAt' },
  ]);
  const newerRevisions = await Document.find({
    owner: req.user._id,
    previousRevision: doc._id,
  }).select('title revision createdAt');
  return sendSuccess(res, { document: doc, newerRevisions });
}

/**
 * DELETE /api/documents/:id
 * Order matters: vectors first (so nothing can be retrieved from a deleted document),
 * then the file, then the record. If the AI service is down, nothing is deleted.
 */
export async function deleteDocument(req, res) {
  const doc = await findOwnedOr404(Document, req.params.id, req.user._id, { label: 'Document' });
  if (doc.status === 'processing') {
    throw ApiError.conflict(
      'This document is still being processed. Try again when processing finishes.',
    );
  }

  const result = await aiClient.delete(`/internal/documents/${doc.id}`, {
    query: { userId: doc.owner.toString() },
  });
  await removeFile(doc.storagePath);
  await Document.updateMany(
    { owner: doc.owner, previousRevision: doc._id },
    { $unset: { previousRevision: 1 } },
  );
  await doc.deleteOne();

  return sendSuccess(
    res,
    { id: doc.id, deletedChunks: result.deletedChunks },
    { message: 'Document deleted' },
  );
}

/** POST /api/documents/:id/reindex — re-extract and re-embed; old chunks are replaced. */
export async function reindexDocument(req, res) {
  const doc = await findOwnedOr404(Document, req.params.id, req.user._id, { label: 'Document' });
  if (['queued', 'processing'].includes(doc.status)) {
    throw ApiError.conflict('This document is already queued or being processed');
  }
  doc.status = 'queued';
  doc.processingStage = undefined;
  doc.processingError = undefined;
  await doc.save();

  const result = await queueIngestion(doc, { replaceExisting: true });
  return sendSuccess(
    res,
    { document: doc, processing: result },
    {
      status: 202,
      message: result.queued ? 'Re-indexing started' : 'Re-indexing could not start',
    },
  );
}

/** POST /api/internal/documents/:id/status — called by the AI service only. */
export async function processingStatusCallback(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Document not found');
  const { status, stage, chunkCount, pageCount, error } = req.body;

  const update = { status, processingStage: status === 'processing' ? stage : undefined };
  if (status === 'indexed') {
    Object.assign(update, {
      chunkCount,
      pageCount,
      indexedAt: new Date(),
      processingError: undefined,
    });
  } else if (status === 'failed') {
    Object.assign(update, { processingError: error ?? 'Processing failed', chunkCount: 0 });
  }
  const $unset = Object.fromEntries(
    Object.entries(update)
      .filter(([, v]) => v === undefined)
      .map(([k]) => [k, 1]),
  );
  const $set = Object.fromEntries(Object.entries(update).filter(([, v]) => v !== undefined));

  const doc = await Document.findByIdAndUpdate(
    req.params.id,
    { $set, $unset },
    { returnDocument: 'after' },
  );
  if (!doc) throw ApiError.notFound('Document not found');
  return sendSuccess(res, { id: doc.id, status: doc.status });
}

/**
 * DELETE /api/documents  { confirm: "DELETE" } - remove all of the user's documents,
 * their files and their search-index entries (Settings > Data management).
 * Refused while a document is queued or processing, so nothing is half-deleted.
 */
export async function deleteAllDocuments(req, res) {
  const owner = req.user._id;
  const busy = await Document.countDocuments({ owner, status: { $in: ['queued', 'processing'] } });
  if (busy) {
    throw ApiError.conflict(
      `${busy} document${busy === 1 ? ' is' : 's are'} still being processed. Try again when processing finishes.`,
    );
  }
  const docs = await Document.find({ owner }).select('storagePath');
  let deletedChunks = 0;
  // One document at a time: index entries, then the file, then the record - so an
  // interruption never leaves a record whose index entries are already gone.
  for (const doc of docs) {
    const result = await aiClient.delete(`/internal/documents/${doc.id}`, {
      query: { userId: String(owner) },
    });
    deletedChunks += result.deletedChunks ?? 0;
    await removeFile(doc.storagePath);
    await doc.deleteOne();
  }
  return sendSuccess(
    res,
    { deletedDocuments: docs.length, deletedChunks },
    {
      message: `Deleted ${docs.length} document${docs.length === 1 ? '' : 's'} and their search index`,
    },
  );
}
