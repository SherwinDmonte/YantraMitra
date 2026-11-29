import mongoose from 'mongoose';

import {
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  MACHINE_CATEGORIES,
  SOURCE_TYPES,
} from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

/**
 * Metadata for an uploaded (or authorised web-downloaded) document.
 * The file itself lives on local disk (storagePath); its chunks and embeddings
 * live in ChromaDB, keyed by this document's id.
 */
const documentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    machine: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine' },

    title: { type: String, required: true, trim: true, maxlength: 200 },
    originalName: { type: String, trim: true, maxlength: 255 },
    storagePath: { type: String, private: true }, // server-side path, never exposed
    mimeType: { type: String, default: 'application/pdf' },
    sizeBytes: { type: Number, min: 0 },
    checksum: { type: String, match: /^[a-f0-9]{64}$/ }, // SHA-256, duplicate detection
    pageCount: { type: Number, min: 0 },

    docType: { type: String, enum: DOCUMENT_TYPES, default: 'manual' },
    manufacturer: { type: String, trim: true, maxlength: 100 },
    model: { type: String, trim: true, maxlength: 100 },
    category: { type: String, enum: MACHINE_CATEGORIES },
    revision: { type: String, trim: true, maxlength: 50 },
    // Points to the previous revision of the same manual, if any.
    previousRevision: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },

    sourceType: { type: String, enum: SOURCE_TYPES, default: 'upload' },
    sourceUrl: { type: String, trim: true, maxlength: 2048 },
    publisher: { type: String, trim: true, maxlength: 200 },
    isOfficialSource: { type: Boolean, default: false },

    status: { type: String, enum: DOCUMENT_STATUSES, default: 'queued' },
    // Finer-grained step while processing: extracting / chunking / embedding / storing.
    processingStage: { type: String, maxlength: 30 },
    chunkCount: { type: Number, default: 0, min: 0 },
    processingError: { type: String, maxlength: 2000 },
    indexedAt: { type: Date },
  },
  { timestamps: true },
);

documentSchema.plugin(toJSONPlugin);

documentSchema.index({ owner: 1, createdAt: -1 });
documentSchema.index({ owner: 1, status: 1 });
documentSchema.index({ owner: 1, machine: 1 });
documentSchema.index({ owner: 1, manufacturer: 1, model: 1 });
// The same file cannot be uploaded twice by the same user.
documentSchema.index(
  { owner: 1, checksum: 1 },
  { unique: true, partialFilterExpression: { checksum: { $type: 'string' } } },
);

const Document = mongoose.model('Document', documentSchema);
export default Document;
