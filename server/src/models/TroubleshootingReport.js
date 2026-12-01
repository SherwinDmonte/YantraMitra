import mongoose from 'mongoose';

import { CONFIDENCE_LEVELS, EVIDENCE_TYPES } from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

const { Schema } = mongoose;

/**
 * A source that a report cites. `sourceId` (e.g. "S1") is the label Gemini
 * uses in citations; every citation must reference one of these.
 */
const sourceSchema = new Schema(
  {
    sourceId: { type: String, required: true, maxlength: 20 },
    origin: { type: String, enum: ['knowledge_base', 'web'], required: true },
    title: { type: String, trim: true, maxlength: 300 },
    document: { type: Schema.Types.ObjectId, ref: 'Document' }, // knowledge-base sources
    url: { type: String, trim: true, maxlength: 2048 }, // web sources
    publisher: { type: String, trim: true, maxlength: 200 },
    pageStart: { type: Number, min: 0 },
    pageEnd: { type: Number, min: 0 },
    section: { type: String, trim: true, maxlength: 300 },
    isOfficial: { type: Boolean, default: false },
    // Web sources: official | known_technical | third_party | forum
    sourceClass: { type: String, maxlength: 30 },
    revision: { type: String, maxlength: 50 },
    documentDate: { type: Date },
    retrievedAt: { type: Date },
    relevanceScore: { type: Number },
  },
  { _id: false },
);

const evidenceItemSchema = new Schema(
  {
    sourceId: { type: String, required: true, maxlength: 20 },
    excerpt: { type: String, maxlength: 3000 },
  },
  { _id: false },
);

// A cause / step / action, labelled as confirmed, inferred or requiring verification.
const findingSchema = new Schema(
  {
    text: { type: String, required: true, maxlength: 3000 },
    details: { type: String, maxlength: 5000 },
    evidenceType: { type: String, enum: EVIDENCE_TYPES, required: true },
    likelihood: { type: String, enum: CONFIDENCE_LEVELS }, // used for possible causes
    citations: { type: [String], default: [] },
  },
  { _id: false },
);

const reportSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    session: { type: Schema.Types.ObjectId, ref: 'TroubleshootingSession', required: true },

    // The 11 required report sections.
    problemSummary: { type: String, maxlength: 5000 },
    machineInformation: { type: Schema.Types.Mixed }, // snapshot of machine details
    reportedSymptoms: { type: [String], default: [] },
    errorCodeAnalysis: { type: String, maxlength: 5000 },
    possibleCauses: { type: [findingSchema], default: [] },
    supportingEvidence: { type: [evidenceItemSchema], default: [] },
    diagnosticSteps: { type: [findingSchema], default: [] },
    correctiveActions: { type: [findingSchema], default: [] },
    safetyPrecautions: { type: [String], default: [] },
    sources: { type: [sourceSchema], default: [] },
    confidence: {
      level: { type: String, enum: CONFIDENCE_LEVELS },
      score: { type: Number, min: 0, max: 1 },
      rationale: { type: String, maxlength: 2000 },
    },
    evidenceQuality: {
      level: { type: String, enum: CONFIDENCE_LEVELS },
      knowledgeBaseSources: { type: Number, min: 0, default: 0 },
      webSources: { type: Number, min: 0, default: 0 },
      officialSources: { type: Number, min: 0, default: 0 },
      insufficientEvidence: { type: Boolean, default: false },
      notes: { type: String, maxlength: 2000 },
    },

    // Generation metadata (for evaluation and debugging).
    generation: {
      model: { type: String },
      promptVersion: { type: String },
      latencyMs: { type: Number },
      retrievalStats: { type: Schema.Types.Mixed },
    },
  },
  { timestamps: true },
);

reportSchema.plugin(toJSONPlugin);

reportSchema.index({ owner: 1, createdAt: -1 });
reportSchema.index({ session: 1 });

const TroubleshootingReport = mongoose.model('TroubleshootingReport', reportSchema);
export default TroubleshootingReport;
