import { Router } from 'express';

import { getChatUsage, getConversation, sendMessage } from '../controllers/chat.controller.js';
import { protect } from '../middleware/auth.js';
import { chatLimiter } from '../middleware/rateLimiter.js';
import validate from '../middleware/validate.js';
import { chatSessionParamSchema, sendMessageSchema } from '../validators/chat.validators.js';

const router = Router();

router.use(protect);

router.post('/', chatLimiter, validate({ body: sendMessageSchema }), sendMessage);
router.get('/usage', getChatUsage);
router.get('/:sessionId', validate({ params: chatSessionParamSchema }), getConversation);

export default router;
