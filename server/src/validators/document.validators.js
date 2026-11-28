import mongoose from 'mongoose';
import { z } from 'zod';

import { DOCUMENT_STATUSES, DOCUMENT_TYPES, MACHINE_CATEGORIES } from '../constants/index.js';

// Multipart form fields always arrive as strings; empty strings mean "not provided".
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((v) => (v === '' ? undefined : v))
    .optional();

const objectId = (label) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? undefined : v))
    .refine((v) => v === undefined || mongoose.isValidObjectId(v), `Invalid ${label}`)
    .optional();

export const uploadDocumentSchema = z
  .object({
    title: optionalText(200),
    docType: z.enum(DOCUMENT_TYPES).default('manual'),
    manufacturer: optionalText(100),
    model: optionalText(100),
    category: z
      .union([z.enum(MACHINE_CATEGORIES), z.literal('')])
      .transform((v) => (v === '' ? undefined : v))
      .optional(),
    revision: optionalText(50),
    machine: objectId('machine id'),
    previousRevision: objectId('previous revision id'),
    publisher: optionalText(200),
  })
  .strict();

export const listDocumentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  docType: z.enum(DOCUMENT_TYPES).optional(),
  machine: z
    .string()
    .refine((v) => mongoose.isValidObjectId(v), 'Invalid machine id')
    .optional(),
  search: z.string().trim().max(100).optional(),
});

// Body of the AI service's status callback (camelCase, from Python).
export const statusCallbackSchema = z.object({
  documentId: z.string(),
  status: z.enum(DOCUMENT_STATUSES),
  stage: z.string().max(30).optional(),
  chunkCount: z.number().int().min(0).optional(),
  pageCount: z.number().int().min(0).optional(),
  error: z.string().max(2000).nullable().optional(),
  updatedAt: z.string().optional(),
});
