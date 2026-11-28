import { Router } from 'express';

import { dbStatus } from '../config/db.js';
import config from '../config/env.js';
import authRoutes from './auth.routes.js';
import dashboardRoutes from './dashboard.routes.js';
import machineRoutes from './machine.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  const database = dbStatus();
  res.status(database === 'connected' ? 200 : 503).json({
    success: database === 'connected',
    service: 'yantramitra-server',
    status: database === 'connected' ? 'ok' : 'degraded',
    database,
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/machines', machineRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;
