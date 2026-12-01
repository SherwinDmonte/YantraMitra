import mongoose from 'mongoose';

/**
 * Gemini-backed work started per day: analyses (DAILY_REPORT_LIMIT) and chat answers
 * (DAILY_CHAT_LIMIT).
 *
 * `day` is the date in US Pacific time, because Gemini free-tier daily quotas reset
 * at midnight Pacific. The unique index makes the "check and count" atomic: two
 * simultaneous requests can never both take the last slot.
 */
const dailyUsageSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD (Pacific)
    reports: { type: Number, default: 0, min: 0 },
    chats: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

const DailyUsage = mongoose.model('DailyUsage', dailyUsageSchema);
export default DailyUsage;
