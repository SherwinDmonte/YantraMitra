import mongoose from 'mongoose';

import { FEEDBACK_TARGETS, FEEDBACK_TYPES } from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

const { Schema } = mongoose;

const feedbackSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: FEEDBACK_TARGETS, required: true },
    session: { type: Schema.Types.ObjectId, ref: 'TroubleshootingSession' },
    report: { type: Schema.Types.ObjectId, ref: 'TroubleshootingReport' },
    message: { type: Schema.Types.ObjectId, ref: 'ChatMessage' },
    type: { type: String, enum: FEEDBACK_TYPES, required: true },
    comment: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);

feedbackSchema.plugin(toJSONPlugin);

feedbackSchema.index({ owner: 1, createdAt: -1 });
feedbackSchema.index({ type: 1, createdAt: -1 });
feedbackSchema.index({ report: 1 });
// One feedback per user and target (looked up before every save).
feedbackSchema.index({ owner: 1, targetType: 1, report: 1, message: 1, session: 1 });

// The reference matching `targetType` must be present.
feedbackSchema.pre('validate', function requireTargetRef() {
  if (this.targetType && !this[this.targetType]) {
    this.invalidate(
      this.targetType,
      `${this.targetType} is required when targetType is "${this.targetType}"`,
    );
  }
});

const Feedback = mongoose.model('Feedback', feedbackSchema);
export default Feedback;
