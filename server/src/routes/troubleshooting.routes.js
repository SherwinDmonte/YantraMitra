import { Router } from 'express';

import {
  createSession,
  deleteHistory,
  getSession,
  getUsage,
  listSessions,
  retrySession,
} from '../controllers/troubleshooting.controller.js';
import { protect } from '../middleware/auth.js';
import { reportLimiter } from '../middleware/rateLimiter.js';
import validate from '../middleware/validate.js';
import {
  createTroubleshootingSchema,
  listTroubleshootingQuerySchema,
  sessionIdParamSchema,
} from '../validators/troubleshooting.validators.js';
import { confirmDeleteSchema } from '../validators/report.validators.js';

const router = Router();

router.use(protect);

router
  .route('/')
  .get(validate({ query: listTroubleshootingQuerySchema }), listSessions)
  .post(reportLimiter, validate({ body: createTroubleshootingSchema }), createSession)
  .delete(validate({ body: confirmDeleteSchema }), deleteHistory);

router.get('/usage', getUsage);
router.get('/:id', validate({ params: sessionIdParamSchema }), getSession);
router.post('/:id/retry', reportLimiter, validate({ params: sessionIdParamSchema }), retrySession);

export default router;
