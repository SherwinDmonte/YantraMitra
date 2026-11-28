import cors from 'cors';
import express from 'express';

import config from './config/env.js';

const app = express();

app.use(cors({ origin: config.clientUrl }));
app.use(express.json({ limit: '1mb' }));

// Health check: used to confirm the API is running.
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    service: 'yantramitra-server',
    status: 'ok',
    environment: config.nodeEnv,
    timestamp: new Date().toISOString(),
  });
});

// Fallback for unknown routes (full error handling arrives in Phase 2).
app.use((req, res) => {
  res
    .status(404)
    .json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
});

export default app;
