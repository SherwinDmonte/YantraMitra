import mongoose from 'mongoose';

import config from '../config/env.js';
import { TroubleshootingReport, TroubleshootingSession } from '../models/index.js';
import aiClient from './aiClient.js';

/**
 * Runs troubleshooting sessions in the background.
 *
 * POST /api/troubleshooting saves the session and returns immediately; the report
 * (retrieval + web search + Gemini, often 20-90 s) is produced here. The AI service
 * pushes progress stages to /api/internal/troubleshooting/:id/progress while it
 * works, and the browser polls GET /api/troubleshooting/:id.
 *
 * At most MAX_CONCURRENT_REPORTS run at once (protects the free Gemini quota);
 * further sessions wait in a FIFO queue with stage "queued".
 */

const queue = [];
let running = 0;

export const FRIENDLY_ERRORS = {
  ai_unreachable: 'The AI service is not running. Start it and retry.',
  ai_timeout: 'The analysis took too long and was stopped. Please retry.',
  llm_unavailable: 'The AI model is busy right now (free-tier limits). Please retry in a minute.',
  gemini_not_configured: 'The AI model is not configured (GEMINI_API_KEY is missing).',
  generation_failed: 'The AI model could not produce a report. Please retry.',
  daily_quota_exhausted:
    'The free Gemini daily quota is used up for all configured models. It resets at midnight US Pacific time; please retry after that.',
  deadline_exceeded: 'The analysis ran out of time (the AI model was slow or busy). Please retry.',
};

/** Session snapshot -> the machine object the AI service expects (no empty fields). */
function machineForAi(snapshot) {
  const machine = snapshot.toObject ? snapshot.toObject() : { ...snapshot };
  return Object.fromEntries(Object.entries(machine).filter(([, v]) => v != null && v !== ''));
}

export function buildReportRequest(session) {
  return {
    sessionId: session.id,
    userId: String(session.owner),
    machine: machineForAi(session.machineSnapshot),
    ...(session.errorCode ? { errorCode: session.errorCode } : {}),
    problemDescription: session.problemDescription,
    symptoms: session.symptoms ?? [],
    useWebSearch: session.useWebSearch,
    ...(session.documents?.length ? { documentIds: session.documents.map(String) } : {}),
  };
}

/** AI report (camelCase JSON) -> TroubleshootingReport document fields. */
export function mapReport(ai, session) {
  const sources = (ai.sources ?? []).map(({ documentId, ...rest }) => ({
    ...rest,
    ...(documentId && mongoose.isValidObjectId(documentId) ? { document: documentId } : {}),
  }));
  return {
    owner: session.owner,
    session: session._id,
    problemSummary: ai.problemSummary,
    machineInformation: ai.machineInformation,
    reportedSymptoms: ai.reportedSymptoms ?? [],
    errorCodeAnalysis: ai.errorCodeAnalysis,
    possibleCauses: ai.possibleCauses ?? [],
    supportingEvidence: ai.supportingEvidence ?? [],
    diagnosticSteps: ai.diagnosticSteps ?? [],
    correctiveActions: ai.correctiveActions ?? [],
    safetyPrecautions: ai.safetyPrecautions ?? [],
    sources,
    confidence: ai.confidence,
    evidenceQuality: ai.evidenceQuality,
    generation: ai.generation,
  };
}

async function runSession(sessionId) {
  const session = await TroubleshootingSession.findById(sessionId);
  if (!session || session.status !== 'pending') return;

  session.set({
    status: 'processing',
    stage: 'retrieving',
    statusMessage: 'Searching your documents',
    startedAt: new Date(),
    failureCode: undefined,
  });
  await session.save();

  try {
    const { report: aiReport } = await aiClient.post(
      '/internal/report',
      buildReportRequest(session),
      { timeout: config.aiService.reportTimeoutMs, requestId: `report-${session.id}` },
    );
    await TroubleshootingSession.updateOne(
      { _id: session._id },
      { stage: 'saving', statusMessage: 'Saving the report' },
    );
    // A retry replaces the previous (failed or outdated) report.
    await TroubleshootingReport.deleteMany({ session: session._id });
    const report = await TroubleshootingReport.create(mapReport(aiReport, session));
    await TroubleshootingSession.updateOne(
      { _id: session._id },
      {
        status: 'completed',
        stage: 'done',
        statusMessage: 'Report ready',
        report: report._id,
        completedAt: new Date(),
        lastActivityAt: new Date(),
      },
    );
  } catch (err) {
    const code = err.code || 'report_failed';
    console.error(`[troubleshooting] session ${session.id} failed: ${code} - ${err.message}`);
    await TroubleshootingSession.updateOne(
      { _id: session._id },
      {
        status: 'failed',
        failureCode: code,
        statusMessage: (FRIENDLY_ERRORS[code] ?? err.message ?? 'The analysis failed').slice(
          0,
          500,
        ),
        completedAt: new Date(),
        lastActivityAt: new Date(),
      },
    );
  }
}

function pump() {
  while (running < config.aiService.maxConcurrentReports && queue.length) {
    const id = queue.shift();
    running += 1;
    runSession(id)
      .catch((err) => console.error('[troubleshooting] unexpected runner error', err))
      .finally(() => {
        running -= 1;
        pump();
      });
  }
}

/** Queue a pending session for processing (returns immediately). */
export function enqueue(sessionId) {
  const id = String(sessionId);
  if (!queue.includes(id)) queue.push(id);
  pump();
}

/** Sessions left pending/processing by a previous server run cannot finish: mark them failed. */
export async function recoverInterruptedSessions() {
  const result = await TroubleshootingSession.updateMany(
    { status: { $in: ['pending', 'processing'] } },
    {
      status: 'failed',
      failureCode: 'interrupted',
      statusMessage: 'The analysis was interrupted by a server restart. Please retry.',
    },
  );
  if (result.modifiedCount) {
    console.log(
      `[troubleshooting] marked ${result.modifiedCount} interrupted session(s) as failed`,
    );
  }
}

export const runnerState = () => ({ running, queued: queue.length });
