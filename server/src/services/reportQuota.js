import config from '../config/env.js';
import DailyUsage from '../models/DailyUsage.js';
import ApiError from '../utils/ApiError.js';

const PACIFIC_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date (YYYY-MM-DD) in US Pacific time, when Gemini daily quotas reset. */
export const pacificDay = (date = new Date()) => PACIFIC_DAY.format(date);

/** Analyses started today and the configured limit (0 = unlimited). */
export async function reportUsage(limit = config.aiService.dailyReportLimit, day = pacificDay()) {
  const usage = await DailyUsage.findOne({ day }).lean();
  const used = usage?.reports ?? 0;
  return { used, limit, remaining: limit ? Math.max(0, limit - used) : null, day };
}

/**
 * Count one analysis against today's DAILY_REPORT_LIMIT, or throw 429 if it is used up.
 * Atomic: the conditional increment and the unique `day` index prevent over-counting.
 */
export async function reserveReportSlot(
  limit = config.aiService.dailyReportLimit,
  day = pacificDay(),
) {
  if (!limit) return;
  try {
    const updated = await DailyUsage.findOneAndUpdate(
      { day, reports: { $lt: limit } },
      { $inc: { reports: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    if (updated) return;
  } catch (err) {
    // The upsert tried to insert a second document for `day`: the limit is reached.
    if (err?.code !== 11000) throw err;
  }
  throw new ApiError(
    429,
    `The daily limit of ${limit} analyses has been reached (it protects the free Gemini ` +
      'quota). It resets at midnight US Pacific time; the limit can be changed with ' +
      'DAILY_REPORT_LIMIT in server/.env.',
  );
}

/** Give a slot back when an analysis could not be started after reserving it. */
export async function releaseReportSlot(
  limit = config.aiService.dailyReportLimit,
  day = pacificDay(),
) {
  if (!limit) return;
  await DailyUsage.updateOne({ day, reports: { $gt: 0 } }, { $inc: { reports: -1 } });
}
