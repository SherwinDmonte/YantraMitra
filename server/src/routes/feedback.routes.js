import { Router } from 'express';

import { deleteFeedback, submitFeedback } from '../controllers/feedback.controller.js';
import { protect } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import { feedbackIdParamSchema, feedbackSchema } from '../validators/report.validators.js';

const router = Router();
router.use(protect);

router.post('/', validate({ body: feedbackSchema }), submitFeedback);
router.delete('/:id', validate({ params: feedbackIdParamSchema }), deleteFeedback);

export default router;
