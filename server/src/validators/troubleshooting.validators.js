import mongoose from 'mongoose';
import { z } from 'zod';

import {
  MACHINE_CATEGORIES,
  SESSION_STATUSES,
  TROUBLESHOOTING_STAGES,
} from '../constants/index.js';

const objectId = (label = 'id') =>
  z.string().refine((v) => mongoose.isValidObjectId(v), `Invalid ${label}`);

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((v) => (v === '' ? undefined : v))
    .optional();

/** Machine details typed in directly (when no saved machine is selected). */
const machineDetails = z
  .object({
    category: z.enum(MACHINE_CATEGORIES, { error: 'Select a valid machine category' }),
    customCategory: optionalText(80),
    manufacturer: z
      .string({ error: 'Manufacturer is required' })
      .trim()
      .min(1, 'Manufacturer is required')
      .max(100),
    model: z.string({ error: 'Model is required' }).trim().min(1, 'Model is required').max(100),
    serialNumber: optionalText(100),
    ageYears: z.number().min(0).max(100).optional(),
  })
  .strict()
  .refine((m) => m.category !== 'other' || Boolean(m.customCategory), {
    message: 'Describe the equipment type when the category is "Other"',
    path: ['customCategory'],
  });

export const createTroubleshootingSchema = z
  .object({
    machineId: objectId('machine id').optional(),
    machine: machineDetails.optional(),
    operatingConditions: optionalText(2000),
    errorCode: optionalText(50),
    problemDescription: z
      .string({ error: 'Describe the problem' })
      .trim()
      .min(5, 'Describe the problem in at least 5 characters')
      .max(5000, 'The description must be at most 5000 characters'),
    symptoms: z
      .array(z.string().trim().min(1).max(300, 'A symptom must be at most 300 characters'))
      .max(30, 'A maximum of 30 symptoms is allowed')
      .default([]),
    useWebSearch: z.boolean().default(true),
    documentIds: z.array(objectId('document id')).max(100).optional(),
  })
  .strict()
  .refine((d) => Boolean(d.machineId) !== Boolean(d.machine), {
    message: 'Select a saved machine or enter the machine details (not both)',
    path: ['machine'],
  });

export const listTroubleshootingQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(SESSION_STATUSES).optional(),
  machineId: objectId('machine id').optional(),
  search: z.string().trim().max(100).optional(),
  category: z.enum(MACHINE_CATEGORIES).optional(),
  errorCode: z.string().trim().max(50).optional(),
  from: z.coerce.date({ error: 'Invalid start date' }).optional(),
  to: z.coerce.date({ error: 'Invalid end date' }).optional(),
  sort: z.enum(['newest', 'oldest', 'activity']).default('newest'),
});

export const sessionIdParamSchema = z.object({ id: objectId('session id') });

export const progressCallbackSchema = z.object({
  stage: z.enum(TROUBLESHOOTING_STAGES),
  message: z.string().max(500).optional(),
});
