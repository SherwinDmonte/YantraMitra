import mongoose from 'mongoose';
import { z } from 'zod';

import { MACHINE_CATEGORIES } from '../constants/index.js';

// Optional text: trimmed; empty string becomes undefined so it is not stored.
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .transform((v) => (v === '' ? undefined : v))
    .optional();

const requiredText = (label, max) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const machineFields = {
  name: optionalText(100),
  category: z.enum(MACHINE_CATEGORIES, { error: 'Select a valid machine category' }),
  customCategory: optionalText(80),
  manufacturer: requiredText('Manufacturer', 100),
  model: requiredText('Model', 100),
  serialNumber: optionalText(100),
  ageYears: z
    .union([z.number(), z.null()])
    .refine((v) => v === null || (v >= 0 && v <= 100), 'Age must be between 0 and 100 years')
    .optional(),
  operatingConditions: optionalText(2000),
  location: optionalText(120),
  notes: optionalText(2000),
};

const requireCustomCategory = (data) => data.category !== 'other' || Boolean(data.customCategory);
const customCategoryIssue = {
  message: 'Describe the equipment type when the category is "Other"',
  path: ['customCategory'],
};

export const createMachineSchema = z
  .object(machineFields)
  .strict()
  .refine(requireCustomCategory, customCategoryIssue);

// Partial update. `null` clears an optional field.
const nullable = (schema) => z.union([schema, z.null()]);
export const updateMachineSchema = z
  .object({
    name: nullable(optionalText(100)),
    category: machineFields.category.optional(),
    customCategory: nullable(optionalText(80)),
    manufacturer: requiredText('Manufacturer', 100).optional(),
    model: requiredText('Model', 100).optional(),
    serialNumber: nullable(optionalText(100)),
    ageYears: machineFields.ageYears,
    operatingConditions: nullable(optionalText(2000)),
    location: nullable(optionalText(120)),
    notes: nullable(optionalText(2000)),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: 'No fields to update' });

export const listMachinesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
  category: z.enum(MACHINE_CATEGORIES).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['newest', 'oldest', 'name', 'manufacturer']).default('newest'),
});

export const idParamSchema = z.object({
  id: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id'),
});
