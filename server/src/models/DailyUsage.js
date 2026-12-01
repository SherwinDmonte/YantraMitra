import mongoose from 'mongoose';

/**
 * Analyses started per day, for the configurable DAILY_REPORT_LIMIT.
 *
 * `day` is the date in US Pacific time, because Gemini free-tier daily quotas reset
 * at midnight Pacific. The unique index makes the "check and count" atomic: two
 * simultaneous requests can never both take the last slot.
 */
const dailyUsageSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD (Pacific)
    reports: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

const DailyUsage = mongoose.model('DailyUsage', dailyUsageSchema);
export default DailyUsage;
