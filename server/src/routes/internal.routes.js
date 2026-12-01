import { Router } from 'express';

import { processingStatusCallback } from '../controllers/document.controller.js';
import { progressCallback } from '../controllers/troubleshooting.controller.js';
import { requireInternalKey } from '../middleware/internalAuth.js';
import validate from '../middleware/validate.js';
import { statusCallbackSchema } from '../validators/document.validators.js';
import {
  progressCallbackSchema,
  sessionIdParamSchema,
} from '../validators/troubleshooting.validators.js';

/** Routes called by the Python AI service (never by the browser). */
const router = Router();
router.use(requireInternalKey);

router.post(
  '/documents/:id/status',
  validate({ body: statusCallbackSchema }),
  processingStatusCallback,
);

router.post(
  '/troubleshooting/:id/progress',
  validate({ params: sessionIdParamSchema, body: progressCallbackSchema }),
  progressCallback,
);

export default router;
