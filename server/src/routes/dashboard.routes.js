import { Router } from 'express';
import { z } from 'zod';

import { getDashboardStats } from '../controllers/dashboard.controller.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';

const isValidTimeZone = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const statsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
  tz: z.string().max(64).refine(isValidTimeZone, 'Invalid time zone').default('UTC'),
});

const router = Router();

router.get('/stats', protect, validate({ query: statsQuerySchema }), getDashboardStats);

export default router;
