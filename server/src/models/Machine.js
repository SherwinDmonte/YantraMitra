import mongoose from 'mongoose';

import { MACHINE_CATEGORIES } from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

const machineSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Optional friendly label, e.g. "Line 3 lathe"
    name: { type: String, trim: true, maxlength: 100 },
    category: { type: String, enum: MACHINE_CATEGORIES, required: true },
    // Free-text category when `category` is "other"
    customCategory: { type: String, trim: true, maxlength: 80 },
    manufacturer: { type: String, required: true, trim: true, maxlength: 100 },
    model: { type: String, required: true, trim: true, maxlength: 100 },
    serialNumber: { type: String, trim: true, maxlength: 100 },
    ageYears: { type: Number, min: 0, max: 100 },
    operatingConditions: { type: String, trim: true, maxlength: 2000 },
    location: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);

machineSchema.plugin(toJSONPlugin);

machineSchema.index({ owner: 1, createdAt: -1 });
machineSchema.index({ owner: 1, category: 1 });
machineSchema.index({ owner: 1, manufacturer: 1, model: 1 });
// A serial number must be unique per user (when provided).
machineSchema.index(
  { owner: 1, serialNumber: 1 },
  { unique: true, partialFilterExpression: { serialNumber: { $type: 'string', $gt: '' } } },
);

machineSchema.pre('validate', function requireCustomCategory() {
  if (this.category === 'other' && !this.customCategory) {
    this.invalidate('customCategory', 'customCategory is required when category is "other"');
  }
});

const Machine = mongoose.model('Machine', machineSchema);
export default Machine;
