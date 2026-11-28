import app from './app.js';
import config from './config/env.js';

const server = app.listen(config.port, () => {
  console.log(`[server] YantraMitra API listening on http://localhost:${config.port}`);
});

// Graceful shutdown on Ctrl+C / termination signals.
const shutdown = (signal) => {
  console.log(`[server] ${signal} received, shutting down...`);
  server.close(() => process.exit(0));
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
