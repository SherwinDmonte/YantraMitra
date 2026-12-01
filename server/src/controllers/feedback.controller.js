import {
  ChatMessage,
  Feedback,
  TroubleshootingReport,
  TroubleshootingSession,
} from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { sendSuccess } from '../utils/response.js';

/** The target must belong to the user; returns the refs to store with the feedback. */
async function resolveTarget(targetType, targetId, owner) {
  if (targetType === 'report') {
    const report = await findOwnedOr404(TroubleshootingReport, targetId, owner, {
      label: 'Report',
      select: 'session',
    });
    return { report: report._id, session: report.session };
  }
  if (targetType === 'message') {
    const message = await findOwnedOr404(ChatMessage, targetId, owner, {
      label: 'Message',
      select: 'session role',
    });
    if (message.role !== 'assistant') {
      throw ApiError.badRequest('Feedback can only be given on answers, not on questions');
    }
    return { message: message._id, session: message.session };
  }
  const session = await findOwnedOr404(TroubleshootingSession, targetId, owner, {
    label: 'Troubleshooting session',
    select: '_id',
  });
  return { session: session._id };
}

/**
 * POST /api/feedback  { targetType, targetId, type, comment? }
 * One feedback per user and target: sending again replaces the earlier choice.
 */
export async function submitFeedback(req, res) {
  const { targetType, targetId, type, comment } = req.body;
  const owner = req.user._id;
  const refs = await resolveTarget(targetType, targetId, owner);
  const key = { owner, targetType, [targetType]: refs[targetType] };

  const existing = await Feedback.findOne(key);
  const feedback = existing ?? new Feedback(key);
  feedback.set({ ...refs, type, comment: comment || undefined });
  await feedback.save();
  return sendSuccess(
    res,
    { feedback },
    { status: existing ? 200 : 201, message: 'Thank you for the feedback' },
  );
}

/** DELETE /api/feedback/:id - withdraw one's own feedback. */
export async function deleteFeedback(req, res) {
  const feedback = await findOwnedOr404(Feedback, req.params.id, req.user._id, {
    label: 'Feedback',
  });
  await feedback.deleteOne();
  return sendSuccess(res, { id: feedback.id }, { message: 'Feedback removed' });
}
