import { Router } from 'express';

import { dbStatus } from '../config/db.js';
import config from '../config/env.js';
import aiClient from '../services/aiClient.js';
import authRoutes from './auth.routes.js';
import chatRoutes from './chat.routes.js';
import dashboardRoutes from './dashboard.routes.js';
import documentRoutes from './document.routes.js';
import feedbackRoutes from './feedback.routes.js';
import internalRoutes from './internal.routes.js';
import machineRoutes from './machine.routes.js';
import reportRoutes from './report.routes.js';
import systemRoutes from './system.routes.js';
import troubleshootingRoutes from './troubleshooting.routes.js';

const router = Router();

router.get('/health', async (_req, res) => {
  const database = dbStatus();
  const ai = await aiClient.health(); // short timeout, never throws
  const ok = database === 'connected';
  // The API itself is healthy when its database is up; the AI service is reported separately.
  res.status(ok ? 200 : 503).json({
    success: ok,
    service: 'yantramitra-server',
    status: ok && ai.reachable ? 'ok' : 'degraded',
    database,
    aiService: { reachable: ai.reachable, status: ai.status },
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/machines', machineRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/system', systemRoutes);
router.use('/documents', documentRoutes);
router.use('/troubleshooting', troubleshootingRoutes);
router.use('/chat', chatRoutes);
router.use('/reports', reportRoutes);
router.use('/feedback', feedbackRoutes);
// Called by the AI service only (internal API key).
router.use('/internal', internalRoutes);

export default router;
