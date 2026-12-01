import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import config from './config/env.js';
import './models/index.js'; // register all models (and build their indexes) at startup
import { recoverInterruptedSessions } from './services/troubleshootingRunner.js';

async function start() {
  try {
    await connectDB();
    await recoverInterruptedSessions();
  } catch (err) {
    console.error('[server] Could not connect to MongoDB, exiting.', err.message);
    process.exit(1);
  }

  const server = app.listen(config.port, () => {
    console.log(`[server] YantraMitra API listening on http://localhost:${config.port}`);
  });

  // Graceful shutdown on Ctrl+C / termination signals.
  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

start();
