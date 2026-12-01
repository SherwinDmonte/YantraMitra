import mongoose from 'mongoose';
import { z } from 'zod';

import {
  CONFIDENCE_LEVELS,
  FEEDBACK_TARGETS,
  FEEDBACK_TYPES,
  MACHINE_CATEGORIES,
} from '../constants/index.js';

const objectId = (label = 'id') =>
  z.string().refine((v) => mongoose.isValidObjectId(v), `Invalid ${label}`);

export const listReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  confidence: z.enum(CONFIDENCE_LEVELS).optional(),
  insufficient: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  category: z.enum(MACHINE_CATEGORIES).optional(),
  search: z.string().trim().max(100).optional(),
  from: z.coerce.date({ error: 'Invalid start date' }).optional(),
  to: z.coerce.date({ error: 'Invalid end date' }).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});

export const reportIdParamSchema = z.object({ id: objectId('report id') });

export const feedbackSchema = z.object({
  targetType: z.enum(FEEDBACK_TARGETS),
  targetId: objectId('target id'),
  type: z.enum(FEEDBACK_TYPES),
  comment: z
    .string()
    .trim()
    .max(2000, 'Comments can be at most 2000 characters')
    .optional()
    .transform((v) => v || undefined),
});

export const feedbackIdParamSchema = z.object({ id: objectId('feedback id') });

/** Bulk deletion must be confirmed explicitly (the UI asks the user to type DELETE). */
export const confirmDeleteSchema = z.object({
  confirm: z.literal('DELETE', { error: 'Type DELETE to confirm' }),
});
