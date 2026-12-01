import {
  ChatMessage,
  Document,
  Feedback,
  Machine,
  TroubleshootingReport,
  TroubleshootingSession,
} from '../models/index.js';
import { releaseReportSlot, reportUsage, reserveReportSlot } from '../services/reportQuota.js';
import { enqueue } from '../services/troubleshootingRunner.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { normalizeErrorCode } from '../utils/errorCode.js';
import { escapeRegex, paginationMeta } from '../utils/query.js';
import { sendSuccess } from '../utils/response.js';

const STAGE_MESSAGES = {
  queued: 'Waiting for a free analysis slot',
  retrieving: 'Searching your documents',
  searching_web: 'Searching official and public documentation online',
  ranking: 'Ranking and verifying evidence',
  generating: 'Analysing the problem with the AI model',
  validating: 'Checking citations and scoring confidence',
  saving: 'Saving the report',
  done: 'Report ready',
};

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  activity: { lastActivityAt: -1 },
};

function buildTitle(errorCode, problem) {
  const text = problem.replace(/\s+/g, ' ').trim();
  const short = text.length > 70 ? `${text.slice(0, 67)}...` : text;
  return errorCode ? `${errorCode} - ${short}` : short;
}

/**
 * POST /api/troubleshooting
 * Saves the session and starts the analysis in the background (202 Accepted).
 * The client then polls GET /api/troubleshooting/:id for progress and the report.
 */
export async function createSession(req, res) {
  const body = req.body;
  const owner = req.user._id;

  let machine;
  let snapshot;
  if (body.machineId) {
    machine = await findOwnedOr404(Machine, body.machineId, owner, { label: 'Machine' });
    snapshot = {
      category: machine.category,
      customCategory: machine.customCategory,
      manufacturer: machine.manufacturer,
      model: machine.model,
      serialNumber: machine.serialNumber,
      ageYears: machine.ageYears,
      operatingConditions: body.operatingConditions ?? machine.operatingConditions,
    };
  } else {
    snapshot = { ...body.machine, operatingConditions: body.operatingConditions };
    if (snapshot.category !== 'other') delete snapshot.customCategory;
  }

  // Only the user's own, fully indexed documents can restrict retrieval.
  let documents = [];
  if (body.documentIds?.length) {
    const ids = [...new Set(body.documentIds)];
    const found = await Document.find({ _id: { $in: ids }, owner }).select('status title');
    if (found.length !== ids.length)
      throw ApiError.notFound('One or more documents were not found');
    const notReady = found.filter((d) => d.status !== 'indexed');
    if (notReady.length) {
      throw ApiError.badRequest(
        `These documents are not indexed yet: ${notReady.map((d) => d.title).join(', ')}`,
      );
    }
    documents = found.map((d) => d._id);
  }

  // Counted only once the request is valid; returned if the session cannot be saved.
  await reserveReportSlot();
  let session;
  try {
    session = await TroubleshootingSession.create({
      owner,
      machine: machine?._id,
      machineSnapshot: snapshot,
      title: buildTitle(body.errorCode, body.problemDescription),
      errorCode: body.errorCode,
      problemDescription: body.problemDescription,
      symptoms: body.symptoms,
      useWebSearch: body.useWebSearch,
      documents,
      status: 'pending',
      stage: 'queued',
      statusMessage: STAGE_MESSAGES.queued,
    });
  } catch (err) {
    await releaseReportSlot();
    throw err;
  }
  enqueue(session.id);

  return sendSuccess(res, { session }, { status: 202, message: 'Analysis started' });
}

/** GET /api/troubleshooting/usage - analyses started today vs DAILY_REPORT_LIMIT. */
export async function getUsage(req, res) {
  return sendSuccess(res, { usage: await reportUsage() });
}

/** GET /api/troubleshooting?page&limit&status&machineId&search&sort */
export async function listSessions(req, res) {
  const { page, limit, status, machineId, search, category, errorCode, from, to, sort } =
    req.validated.query;
  const filter = { owner: req.user._id };
  if (status) filter.status = status;
  if (machineId) filter.machine = machineId;
  if (category) filter['machineSnapshot.category'] = category;
  if (errorCode) {
    // Matches however the code was typed: "e-012", "E 012" and "E012" are the same.
    const key = normalizeErrorCode(errorCode);
    if (key) filter.errorCodeNormalized = new RegExp(escapeRegex(key));
  }
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) {
      // A date without a time means "until the end of that day".
      const end = new Date(to);
      if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0) end.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { title: rx },
      { errorCode: rx },
      { problemDescription: rx },
      { 'machineSnapshot.manufacturer': rx },
      { 'machineSnapshot.model': rx },
    ];
  }

  const [sessions, total] = await Promise.all([
    TroubleshootingSession.find(filter)
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-documents')
      .populate('report', 'confidence.level confidence.score evidenceQuality.level'),
    TroubleshootingSession.countDocuments(filter),
  ]);
  return sendSuccess(res, { sessions, pagination: paginationMeta({ page, limit, total }) });
}

/** GET /api/troubleshooting/:id - session (with progress) and, when completed, the report. */
export async function getSession(req, res) {
  const session = await findOwnedOr404(TroubleshootingSession, req.params.id, req.user._id, {
    label: 'Troubleshooting session',
  });
  await session.populate('documents', 'title status');
  const report = session.report
    ? await TroubleshootingReport.findOne({ _id: session.report, owner: req.user._id })
    : null;
  const feedback = report
    ? await Feedback.findOne({ owner: req.user._id, targetType: 'report', report: report._id })
    : null;
  return sendSuccess(res, { session, report, feedback });
}

/** POST /api/troubleshooting/:id/retry - re-run a failed session. */
export async function retrySession(req, res) {
  const session = await findOwnedOr404(TroubleshootingSession, req.params.id, req.user._id, {
    label: 'Troubleshooting session',
  });
  if (session.status !== 'failed') {
    throw ApiError.conflict('Only a failed analysis can be retried');
  }
  await reserveReportSlot(); // a retry uses the model again, so it counts too
  session.set({
    status: 'pending',
    stage: 'queued',
    statusMessage: STAGE_MESSAGES.queued,
    failureCode: undefined,
    completedAt: undefined,
    lastActivityAt: new Date(),
  });
  await session.save();
  enqueue(session.id);
  return sendSuccess(res, { session }, { status: 202, message: 'Analysis restarted' });
}

/** POST /api/internal/troubleshooting/:id/progress (AI service only). */
export async function progressCallback(req, res) {
  const { stage, message } = req.body;
  const result = await TroubleshootingSession.updateOne(
    { _id: req.params.id, status: 'processing' },
    { stage, statusMessage: (message || STAGE_MESSAGES[stage] || stage).slice(0, 500) },
  );
  return sendSuccess(res, { updated: result.modifiedCount === 1 });
}

/**
 * DELETE /api/troubleshooting  { confirm: "DELETE" } - remove the user's whole
 * troubleshooting history: sessions, reports, follow-up conversations and feedback.
 * Refused while an analysis is still running.
 */
export async function deleteHistory(req, res) {
  const owner = req.user._id;
  const running = await TroubleshootingSession.countDocuments({
    owner,
    status: { $in: ['pending', 'processing'] },
  });
  if (running) {
    throw ApiError.conflict('An analysis is still running. Try again when it has finished.');
  }
  const [messages, feedback, reports, sessions] = await Promise.all([
    ChatMessage.deleteMany({ owner }),
    Feedback.deleteMany({ owner }),
    TroubleshootingReport.deleteMany({ owner }),
    TroubleshootingSession.deleteMany({ owner }),
  ]);
  return sendSuccess(
    res,
    {
      deletedSessions: sessions.deletedCount,
      deletedReports: reports.deletedCount,
      deletedMessages: messages.deletedCount,
      deletedFeedback: feedback.deletedCount,
    },
    { message: 'Troubleshooting history deleted' },
  );
}
