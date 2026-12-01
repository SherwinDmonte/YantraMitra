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

/** What is counted: analyses (reports) and follow-up chat answers. */
const KINDS = {
  reports: {
    limit: () => config.aiService.dailyReportLimit,
    noun: 'analyses',
    setting: 'DAILY_REPORT_LIMIT',
  },
  chats: {
    limit: () => config.aiService.dailyChatLimit,
    noun: 'chat answers',
    setting: 'DAILY_CHAT_LIMIT',
  },
};

/** Used today and the configured limit (0 = unlimited) for one kind. */
export async function usageOf(kind, limit = KINDS[kind].limit(), day = pacificDay()) {
  const usage = await DailyUsage.findOne({ day }).lean();
  const used = usage?.[kind] ?? 0;
  return { used, limit, remaining: limit ? Math.max(0, limit - used) : null, day };
}

/**
 * Count one unit of `kind` against today's limit, or throw 429 if it is used up.
 * Atomic: the conditional increment and the unique `day` index prevent over-counting.
 */
export async function reserveSlot(kind, limit = KINDS[kind].limit(), day = pacificDay()) {
  if (!limit) return;
  try {
    const updated = await DailyUsage.findOneAndUpdate(
      { day, [kind]: { $not: { $gte: limit } } }, // also matches a missing field
      { $inc: { [kind]: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    if (updated) return;
  } catch (err) {
    // The upsert tried to insert a second document for `day`: the limit is reached.
    if (err?.code !== 11000) throw err;
  }
  const { noun, setting } = KINDS[kind];
  throw new ApiError(
    429,
    `The daily limit of ${limit} ${noun} has been reached (it protects the free Gemini ` +
      `quota). It resets at midnight US Pacific time; the limit can be changed with ` +
      `${setting} in server/.env.`,
  );
}

/** Give a slot back when the work could not be done after reserving it. */
export async function releaseSlot(kind, limit = KINDS[kind].limit(), day = pacificDay()) {
  if (!limit) return;
  await DailyUsage.updateOne({ day, [kind]: { $gt: 0 } }, { $inc: { [kind]: -1 } });
}

// Analyses (Phase 9 names, kept for existing callers).
export const reportUsage = (limit, day) => usageOf('reports', limit, day);
export const reserveReportSlot = (limit, day) => reserveSlot('reports', limit, day);
export const releaseReportSlot = (limit, day) => releaseSlot('reports', limit, day);
