import mongoose from 'mongoose';

import config from '../config/env.js';
import {
  ChatMessage,
  Feedback,
  TroubleshootingReport,
  TroubleshootingSession,
} from '../models/index.js';
import aiClient from '../services/aiClient.js';
import { releaseSlot, reserveSlot, usageOf } from '../services/reportQuota.js';
import { FRIENDLY_ERRORS } from '../services/troubleshootingRunner.js';
import ApiError from '../utils/ApiError.js';
import { findOwnedOr404 } from '../utils/ownership.js';
import { sendSuccess } from '../utils/response.js';

/** Turns sent to the AI service; it keeps the most recent CHAT_HISTORY_TURNS of them. */
const HISTORY_SENT = 20;
const MAX_MESSAGES_RETURNED = 500;
/** Chat wording for AI-service failures (the report runner's texts talk about reports). */
const CHAT_ERRORS = {
  ...FRIENDLY_ERRORS,
  ai_timeout: 'The answer took too long and was stopped. Please ask again.',
  generation_failed: 'The AI model could not produce an answer. Please ask again.',
  deadline_exceeded:
    'The answer ran out of time (the AI model was slow or busy). Please ask again.',
};
/** Sessions with an answer being generated (one question at a time per session). */
const inFlight = new Set();

/** Report text pinned into every chat turn: summary, code analysis, top causes. */
export function reportSummary(report) {
  if (!report) return undefined;
  const parts = [report.problemSummary];
  if (report.errorCodeAnalysis) parts.push(`Error code: ${report.errorCodeAnalysis}`);
  const causes = (report.possibleCauses ?? []).slice(0, 4).map((c) => c.text);
  if (causes.length) parts.push(`Most likely causes: ${causes.join('; ')}`);
  const text = parts.filter(Boolean).join(' ');
  return text ? text.slice(0, 5000) : undefined;
}

function machineForAi(snapshot) {
  const machine = snapshot.toObject ? snapshot.toObject() : { ...snapshot };
  return Object.fromEntries(Object.entries(machine).filter(([, v]) => v != null && v !== ''));
}

function mapCitation(c) {
  return {
    sourceId: c.sourceId,
    origin: c.origin,
    title: c.title?.slice(0, 300),
    document: c.documentId && mongoose.isValidObjectId(c.documentId) ? c.documentId : undefined,
    url: c.url,
    pageStart: c.pageStart,
    pageEnd: c.pageEnd,
    isOfficial: Boolean(c.isOfficial),
    sourceClass: c.sourceClass,
    excerpt: c.excerpt?.slice(0, 1000),
  };
}

const sessionSummary = (session, report) => ({
  id: session.id,
  title: session.title,
  status: session.status,
  errorCode: session.errorCode,
  problemDescription: session.problemDescription,
  symptoms: session.symptoms,
  machine: session.machine,
  machineSnapshot: session.machineSnapshot,
  useWebSearch: session.useWebSearch,
  createdAt: session.createdAt,
  lastActivityAt: session.lastActivityAt,
  report: report
    ? {
        id: report.id,
        problemSummary: report.problemSummary,
        confidence: report.confidence?.level,
        insufficientEvidence: report.evidenceQuality?.insufficientEvidence ?? false,
      }
    : null,
});

/** GET /api/chat/usage - chat answers today vs DAILY_CHAT_LIMIT. */
export async function getChatUsage(req, res) {
  return sendSuccess(res, { usage: await usageOf('chats') });
}

/** GET /api/chat/:sessionId - the session's context and its full conversation. */
export async function getConversation(req, res) {
  const session = await findOwnedOr404(TroubleshootingSession, req.params.sessionId, req.user._id, {
    label: 'Troubleshooting session',
  });
  const [report, messages, feedback] = await Promise.all([
    session.report
      ? TroubleshootingReport.findOne({ _id: session.report, owner: req.user._id })
      : null,
    ChatMessage.find({ session: session._id, owner: req.user._id })
      .sort({ createdAt: 1, _id: 1 })
      .limit(MAX_MESSAGES_RETURNED),
    Feedback.find({ owner: req.user._id, session: session._id, targetType: 'message' }),
  ]);
  return sendSuccess(res, {
    session: sessionSummary(session, report),
    messages,
    // messageId -> the user's feedback on that answer
    feedback: Object.fromEntries(feedback.map((f) => [String(f.message), f])),
    pending: inFlight.has(session.id),
  });
}

/**
 * POST /api/chat  { sessionId, message, useWebSearch? }
 * Answers a follow-up question in a completed session. Synchronous (one model call,
 * usually 5-40 s); both turns are saved only when the answer succeeds, so a failed
 * attempt leaves no half conversation and can simply be sent again.
 */
export async function sendMessage(req, res) {
  const { sessionId, message, useWebSearch } = req.body;
  const owner = req.user._id;
  const session = await findOwnedOr404(TroubleshootingSession, sessionId, owner, {
    label: 'Troubleshooting session',
  });
  if (session.status !== 'completed') {
    throw ApiError.conflict('Follow-up questions are available once the report is ready');
  }
  if (inFlight.has(session.id)) {
    throw ApiError.conflict('An answer is still being generated for this session');
  }

  inFlight.add(session.id);
  try {
    await reserveSlot('chats');
    const [report, recent] = await Promise.all([
      TroubleshootingReport.findOne({ _id: session.report, owner }),
      ChatMessage.find({ session: session._id, owner, role: { $in: ['user', 'assistant'] } })
        .sort({ createdAt: -1, _id: -1 })
        .limit(HISTORY_SENT)
        .select('role content'),
    ]);
    const history = recent.reverse().map((m) => ({ role: m.role, content: m.content }));

    let ai;
    try {
      ai = await aiClient.post(
        '/internal/generate',
        {
          sessionId: session.id,
          userId: String(owner),
          question: message,
          machine: machineForAi(session.machineSnapshot),
          ...(session.errorCode ? { errorCode: session.errorCode } : {}),
          problemDescription: session.problemDescription,
          ...(reportSummary(report) ? { reportSummary: reportSummary(report) } : {}),
          history,
          useWebSearch: Boolean(useWebSearch),
          ...(session.documents?.length ? { documentIds: session.documents.map(String) } : {}),
        },
        { timeout: config.aiService.chatTimeoutMs, requestId: `chat-${session.id}` },
      );
    } catch (err) {
      await releaseSlot('chats');
      const friendly = CHAT_ERRORS[err.code];
      if (friendly && err instanceof ApiError) err.message = friendly;
      throw err;
    }

    const now = Date.now();
    const [userMessage, assistantMessage] = await ChatMessage.create([
      { owner, session: session._id, role: 'user', content: message, createdAt: new Date(now) },
      {
        owner,
        session: session._id,
        role: 'assistant',
        content: ai.answer.slice(0, 20000),
        citations: (ai.citations ?? []).map(mapCitation),
        insufficientEvidence: Boolean(ai.insufficientEvidence),
        safetyNote: ai.safetyNote?.slice(0, 2000),
        retrieval: {
          rewrittenQuery: ai.rewrittenQuery,
          useWebSearch: Boolean(useWebSearch),
          sourcesConsidered: ai.sources?.length ?? 0,
          model: ai.model,
          promptVersion: ai.promptVersion,
          latencyMs: ai.latencyMs,
          stats: ai.retrievalStats,
        },
        createdAt: new Date(now + 1),
      },
    ]);
    await TroubleshootingSession.updateOne(
      { _id: session._id },
      { lastActivityAt: new Date(), $inc: { messageCount: 2 } },
    );
    return sendSuccess(
      res,
      { userMessage, assistantMessage },
      { status: 201, message: 'Answer ready' },
    );
  } finally {
    inFlight.delete(session.id);
  }
}
