import { z } from 'zod';

import { MACHINE_CATEGORIES } from '../constants/index.js';

// At least 8 characters with one letter and one number.
const password = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters') // bcrypt only uses the first 72 bytes
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Invalid email address').max(254));

const name = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(80);

const optionalText = (max) => z.string().trim().max(max).optional();

export const registerSchema = z.object({
  name,
  email,
  password,
  jobTitle: optionalText(80),
  organization: optionalText(120),
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(72),
});

export const updateProfileSchema = z
  .object({
    name: name.optional(),
    jobTitle: optionalText(80),
    organization: optionalText(120),
    preferences: z
      .object({
        defaultWebSearch: z.boolean().optional(),
        preferredCategories: z.array(z.enum(MACHINE_CATEGORIES)).max(12).optional(),
      })
      .strict()
      .optional(),
  })
  .strict() // reject attempts to change email, role, password, etc. here
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: 'Current password is required' }).min(1).max(72),
    newPassword: password,
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });
