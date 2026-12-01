import mongoose from 'mongoose';
import { z } from 'zod';

const objectId = (label = 'id') =>
  z.string().refine((v) => mongoose.isValidObjectId(v), `Invalid ${label}`);

export const sendMessageSchema = z.object({
  sessionId: objectId('session id'),
  message: z
    .string({ error: 'Message is required' })
    .trim()
    .min(2, 'Ask a question of at least 2 characters')
    .max(4000, 'Questions can be at most 4000 characters'),
  useWebSearch: z.boolean().default(false),
});

export const chatSessionParamSchema = z.object({ sessionId: objectId('session id') });
