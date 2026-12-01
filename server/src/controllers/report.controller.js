import { Feedback, TroubleshootingReport, TroubleshootingSession } from '../models/index.js';
import { pdfFileName, writeReportPdf } from '../services/reportPdf.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { escapeRegex, paginationMeta } from '../utils/query.js';
import { sendSuccess } from '../utils/response.js';

const SESSION_FIELDS =
  'title errorCode problemDescription symptoms machine machineSnapshot status useWebSearch createdAt lastActivityAt messageCount';

/**
 * GET /api/reports?page&limit&confidence&insufficient&category&search&from&to&sort
 * Reports only (sessions without a finished report are not listed).
 */
export async function listReports(req, res) {
  const { page, limit, confidence, insufficient, category, search, from, to, sort } =
    req.validated.query;
  const filter = { owner: req.user._id };
  if (confidence) filter['confidence.level'] = confidence;
  if (insufficient !== undefined) filter['evidenceQuality.insufficientEvidence'] = insufficient;
  if (category) filter['machineInformation.category'] = category;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { problemSummary: rx },
      { errorCodeAnalysis: rx },
      { 'machineInformation.manufacturer': rx },
      { 'machineInformation.model': rx },
    ];
  }
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) {
      const end = new Date(to);
      if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0) end.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const [reports, total] = await Promise.all([
    TroubleshootingReport.find(filter)
      .sort({ createdAt: sort === 'oldest' ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        'session problemSummary machineInformation confidence evidenceQuality sources.origin createdAt',
      )
      .populate('session', 'title errorCode status'),
    TroubleshootingReport.countDocuments(filter),
  ]);
  return sendSuccess(res, { reports, pagination: paginationMeta({ page, limit, total }) });
}

async function ownedReport(req) {
  const report = await findOwnedOr404(TroubleshootingReport, req.params.id, req.user._id, {
    label: 'Report',
  });
  const session = await TroubleshootingSession.findOne({
    _id: report.session,
    owner: req.user._id,
  }).select(SESSION_FIELDS);
  if (!session) throw ApiError.notFound('Report not found');
  return { report, session };
}

/** GET /api/reports/:id - the report, its session and the user's feedback on it. */
export async function getReport(req, res) {
  const { report, session } = await ownedReport(req);
  const feedback = await Feedback.findOne({
    owner: req.user._id,
    targetType: 'report',
    report: report._id,
  });
  return sendSuccess(res, { report, session, feedback });
}

/** GET /api/reports/:id/pdf - download the report as a PDF. */
export async function downloadReportPdf(req, res) {
  const { report, session } = await ownedReport(req);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${pdfFileName(session)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  await writeReportPdf(report.toJSON(), session.toJSON(), res);
}
