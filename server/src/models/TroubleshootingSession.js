import mongoose from 'mongoose';

import {
  MACHINE_CATEGORIES,
  SESSION_STATUSES,
  TROUBLESHOOTING_STAGES,
} from '../constants/index.js';
import { normalizeErrorCode } from '../utils/errorCode.js';
import toJSONPlugin from './plugins/toJSON.js';

/**
 * Copy of the machine details at the time of troubleshooting, so a session
 * stays accurate even if the Machine record is later edited or deleted.
 */
const machineSnapshotSchema = new mongoose.Schema(
  {
    category: { type: String, enum: MACHINE_CATEGORIES, required: true },
    customCategory: { type: String, trim: true, maxlength: 80 },
    manufacturer: { type: String, required: true, trim: true, maxlength: 100 },
    model: { type: String, required: true, trim: true, maxlength: 100 },
    serialNumber: { type: String, trim: true, maxlength: 100 },
    ageYears: { type: Number, min: 0, max: 100 },
    operatingConditions: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const sessionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    machine: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine' },
    machineSnapshot: { type: machineSnapshotSchema, required: true },

    title: { type: String, trim: true, maxlength: 200 },
    errorCode: { type: String, trim: true, maxlength: 50 },
    errorCodeNormalized: { type: String, maxlength: 50 },
    problemDescription: { type: String, required: true, trim: true, minlength: 5, maxlength: 5000 },
    symptoms: {
      type: [{ type: String, trim: true, maxlength: 300 }],
      default: [],
      validate: [(arr) => arr.length <= 30, 'A maximum of 30 symptoms is allowed'],
    },
    useWebSearch: { type: Boolean, default: true },
    documents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],

    status: { type: String, enum: SESSION_STATUSES, default: 'pending' },
    statusMessage: { type: String, maxlength: 500 },
    // Progress while processing (see TROUBLESHOOTING_STAGES) and failure details.
    stage: { type: String, enum: TROUBLESHOOTING_STAGES, default: 'queued' },
    failureCode: { type: String, maxlength: 60 },
    startedAt: { type: Date },
    completedAt: { type: Date },
    report: { type: mongoose.Schema.Types.ObjectId, ref: 'TroubleshootingReport' },
    lastActivityAt: { type: Date, default: Date.now },
    // Follow-up chat messages (user + assistant) in this session.
    messageCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

sessionSchema.plugin(toJSONPlugin);

sessionSchema.index({ owner: 1, lastActivityAt: -1 });
sessionSchema.index({ owner: 1, errorCodeNormalized: 1 });
sessionSchema.index({ owner: 1, machine: 1 });
sessionSchema.index({ owner: 1, 'machineSnapshot.category': 1 });

sessionSchema.pre('save', function setNormalizedErrorCode() {
  if (this.isModified('errorCode')) {
    this.errorCodeNormalized = this.errorCode ? normalizeErrorCode(this.errorCode) : undefined;
  }
});

const TroubleshootingSession = mongoose.model('TroubleshootingSession', sessionSchema);
export default TroubleshootingSession;
