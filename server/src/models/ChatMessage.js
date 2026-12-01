import mongoose from 'mongoose';

import { CHAT_ROLES } from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

const { Schema } = mongoose;

const citationSchema = new Schema(
  {
    sourceId: { type: String, required: true, maxlength: 20 },
    origin: { type: String, enum: ['knowledge_base', 'web'] },
    title: { type: String, maxlength: 300 },
    document: { type: Schema.Types.ObjectId, ref: 'Document' },
    url: { type: String, maxlength: 2048 },
    pageStart: { type: Number, min: 0 },
    pageEnd: { type: Number, min: 0 },
    isOfficial: { type: Boolean, default: false },
    // Web sources: official | known_technical | third_party | forum
    sourceClass: { type: String, maxlength: 30 },
    // Short preview of the cited passage (shown in the source preview).
    excerpt: { type: String, maxlength: 1000 },
  },
  { _id: false },
);

const chatMessageSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    session: { type: Schema.Types.ObjectId, ref: 'TroubleshootingSession', required: true },
    role: { type: String, enum: CHAT_ROLES, required: true },
    content: { type: String, required: true, maxlength: 20000 },
    citations: { type: [citationSchema], default: [] },
    // Assistant answers: the documentation did not cover the question.
    insufficientEvidence: { type: Boolean },
    safetyNote: { type: String, maxlength: 2000 },
    // Retrieval details for the turn (query rewrite, scores, timings).
    retrieval: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

chatMessageSchema.plugin(toJSONPlugin);

chatMessageSchema.index({ session: 1, createdAt: 1 });
chatMessageSchema.index({ owner: 1, createdAt: -1 });

const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
export default ChatMessage;
