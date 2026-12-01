import {
  Document,
  Feedback,
  Machine,
  TroubleshootingReport,
  TroubleshootingSession,
} from '../models/index.js';
import { FEEDBACK_TYPES } from '../constants/index.js';
import { sendSuccess } from '../utils/response.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD for a date in the given IANA time zone. */
const dayKey = (date, timeZone) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

/**
 * Feedback on reports and chat answers, for evaluating answer quality (11.2.3):
 * counts per type and target, the share of "helpful", and the latest problem reports.
 */
async function feedbackSummary(owner) {
  const [byTypeAndTarget, recentIssues] = await Promise.all([
    Feedback.aggregate([
      { $match: { owner } },
      { $group: { _id: { type: '$type', target: '$targetType' }, count: { $sum: 1 } } },
    ]),
    Feedback.find({ owner, type: { $ne: 'helpful' } })
      .sort({ updatedAt: -1 })
      .limit(5)
      .select('type targetType comment session report message updatedAt')
      .populate('session', 'title'),
  ]);
  const byType = Object.fromEntries(FEEDBACK_TYPES.map((t) => [t, 0]));
  const byTarget = { report: 0, message: 0, session: 0 };
  for (const { _id, count } of byTypeAndTarget) {
    byType[_id.type] = (byType[_id.type] ?? 0) + count;
    byTarget[_id.target] = (byTarget[_id.target] ?? 0) + count;
  }
  const total = Object.values(byType).reduce((a, b) => a + b, 0);
  return {
    total,
    byType,
    byTarget,
    // Share of "helpful" among all feedback (null until there is feedback).
    helpfulRate: total ? Math.round((byType.helpful / total) * 1000) / 1000 : null,
    recentIssues: recentIssues.map((f) => ({
      id: f.id,
      type: f.type,
      targetType: f.targetType,
      comment: f.comment,
      sessionId: f.session?.id,
      sessionTitle: f.session?.title,
      reportId: f.report ? String(f.report) : undefined,
      at: f.updatedAt,
    })),
  };
}

/**
 * GET /api/dashboard/stats?days=30&tz=Asia/Kolkata
 * Everything the dashboard needs in one request, scoped to the signed-in user.
 */
export async function getDashboardStats(req, res) {
  const owner = req.user._id;
  const { days, tz } = req.validated.query;
  const since = new Date(Date.now() - (days - 1) * DAY_MS);
  since.setUTCHours(0, 0, 0, 0);

  const [
    sessionCount,
    machineCount,
    analysedMachines,
    documentCounts,
    reportCount,
    recentReports,
    recentErrorCodes,
    recentDocuments,
    sessionsPerDay,
    sessionsByCategory,
    latestSessions,
    latestMachines,
    distinctErrorCodes,
    feedback,
  ] = await Promise.all([
    TroubleshootingSession.countDocuments({ owner }),
    Machine.countDocuments({ owner }),
    // Distinct machines (manufacturer + model) that have been troubleshot.
    TroubleshootingSession.aggregate([
      { $match: { owner } },
      {
        $group: {
          _id: {
            manufacturer: { $toLower: '$machineSnapshot.manufacturer' },
            model: { $toLower: '$machineSnapshot.model' },
          },
        },
      },
      { $count: 'count' },
    ]),
    Document.aggregate([{ $match: { owner } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    TroubleshootingReport.countDocuments({ owner }),
    TroubleshootingReport.find({ owner })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('session problemSummary confidence createdAt')
      .populate('session', 'title errorCode machineSnapshot status'),
    TroubleshootingSession.aggregate([
      { $match: { owner, errorCodeNormalized: { $exists: true, $ne: null } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$errorCodeNormalized',
          errorCode: { $first: '$errorCode' },
          count: { $sum: 1 },
          lastSearchedAt: { $first: '$createdAt' },
          manufacturer: { $first: '$machineSnapshot.manufacturer' },
          model: { $first: '$machineSnapshot.model' },
          sessionId: { $first: '$_id' },
        },
      },
      { $sort: { lastSearchedAt: -1 } },
      { $limit: 8 },
    ]),
    Document.find({ owner })
      .sort({ createdAt: -1 })
      .limit(5)
      .select('title docType status manufacturer model createdAt'),
    TroubleshootingSession.aggregate([
      { $match: { owner, createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } },
          count: { $sum: 1 },
        },
      },
    ]),
    TroubleshootingSession.aggregate([
      { $match: { owner } },
      { $group: { _id: '$machineSnapshot.category', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    TroubleshootingSession.find({ owner })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('title errorCode machineSnapshot status createdAt'),
    Machine.find({ owner })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('name manufacturer model createdAt'),
    TroubleshootingSession.distinct('errorCodeNormalized', {
      owner,
      errorCodeNormalized: { $exists: true, $ne: null },
    }),
    feedbackSummary(owner),
  ]);

  // Fill missing days with zero so the chart has a continuous axis.
  const perDay = new Map(sessionsPerDay.map((d) => [d._id, d.count]));
  const sessionsOverTime = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = dayKey(new Date(Date.now() - i * DAY_MS), tz);
    if (!sessionsOverTime.some((d) => d.date === key)) {
      sessionsOverTime.push({ date: key, count: perDay.get(key) ?? 0 });
    }
  }

  const docsByStatus = Object.fromEntries(documentCounts.map((d) => [d._id, d.count]));

  // Merge recent events of different kinds into one activity feed.
  const machineLabel = (m) => m.name || `${m.manufacturer} ${m.model}`;
  const sessionLabel = (s) =>
    s.title ||
    `${s.machineSnapshot.manufacturer} ${s.machineSnapshot.model}${s.errorCode ? ` · ${s.errorCode}` : ''}`;
  const recentActivity = [
    ...latestSessions.map((s) => ({
      type: 'session',
      id: s.id,
      title: sessionLabel(s),
      status: s.status,
      at: s.createdAt,
    })),
    ...recentReports.map((r) => ({
      type: 'report',
      id: r.id,
      title: r.session ? sessionLabel(r.session) : 'Troubleshooting report',
      at: r.createdAt,
    })),
    ...recentDocuments.map((d) => ({
      type: 'document',
      id: d.id,
      title: d.title,
      status: d.status,
      at: d.createdAt,
    })),
    ...latestMachines.map((m) => ({
      type: 'machine',
      id: m.id,
      title: machineLabel(m),
      at: m.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 10);

  return sendSuccess(res, {
    totals: {
      sessions: sessionCount,
      machinesRegistered: machineCount,
      machinesAnalysed: analysedMachines[0]?.count ?? 0,
      documents: Object.values(docsByStatus).reduce((a, b) => a + b, 0),
      documentsIndexed: docsByStatus.indexed ?? 0,
      reports: reportCount,
      errorCodes: distinctErrorCodes.length, // distinct codes ever searched (not capped)
    },
    recentReports,
    recentErrorCodes: recentErrorCodes.map(({ _id, ...rest }) => ({ normalized: _id, ...rest })),
    recentDocuments,
    recentActivity,
    feedback,
    charts: {
      days,
      timeZone: tz,
      sessionsOverTime,
      sessionsByCategory: sessionsByCategory.map((c) => ({ category: c._id, count: c.count })),
    },
  });
}
