import { Router } from 'express';

import { protect } from '../middleware/auth.js';
import aiClient from '../services/aiClient.js';
import { sendSuccess } from '../utils/response.js';

const router = Router();

/**
 * GET /api/system/ai-status
 * Full round trip Express → FastAPI (authenticated with the internal key),
 * reporting whether the AI service, Gemini and Tavily are ready.
 */
router.get('/ai-status', protect, async (req, res) => {
  const refresh = req.query.refresh === 'true';
  const status = await aiClient.status({ refresh });
  return sendSuccess(res, {
    aiService: { reachable: true, authenticated: status.authenticated },
    gemini: status.gemini,
    tavily: status.tavily,
  });
});

export default router;
