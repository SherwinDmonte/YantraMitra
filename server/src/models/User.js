import bcrypt from 'bcrypt';
import mongoose from 'mongoose';

import config from '../config/env.js';
import { MACHINE_CATEGORIES, USER_ROLES } from '../constants/index.js';
import toJSONPlugin from './plugins/toJSON.js';

const preferencesSchema = new mongoose.Schema(
  {
    defaultWebSearch: { type: Boolean, default: true },
    preferredCategories: { type: [{ type: String, enum: MACHINE_CATEGORIES }], default: [] },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    // Never returned by queries unless explicitly selected, never serialised.
    passwordHash: { type: String, required: true, select: false, private: true },
    role: { type: String, enum: USER_ROLES, default: 'user' },
    jobTitle: { type: String, trim: true, maxlength: 80 },
    organization: { type: String, trim: true, maxlength: 120 },
    preferences: { type: preferencesSchema, default: () => ({}) },
    // Tokens issued before this moment are rejected (set on password change).
    passwordChangedAt: { type: Date, private: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.plugin(toJSONPlugin);

/** Hash and store a plain-text password. */
userSchema.methods.setPassword = async function setPassword(plainPassword) {
  this.passwordHash = await bcrypt.hash(plainPassword, config.bcryptSaltRounds);
};

/** Compare a plain-text password with the stored hash (requires passwordHash to be selected). */
userSchema.methods.comparePassword = function comparePassword(plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

/** True if the JWT (issued at `iatSeconds`) predates the last password change. */
userSchema.methods.changedPasswordAfter = function changedPasswordAfter(iatSeconds) {
  if (!this.passwordChangedAt) return false;
  return Math.floor(this.passwordChangedAt.getTime() / 1000) > iatSeconds;
};

const User = mongoose.model('User', userSchema);
export default User;
