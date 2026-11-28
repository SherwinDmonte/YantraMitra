import mongoose from 'mongoose';

import config from './env.js';

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mongoose options applied globally.
mongoose.set('strictQuery', true); // ignore unknown fields in query filters

/**
 * Connect to MongoDB Atlas with exponential back-off retries.
 * Throws after MAX_ATTEMPTS so the server does not run without a database.
 */
export async function connectDB() {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      await mongoose.connect(config.mongo.uri, {
        dbName: config.mongo.dbName,
        serverSelectionTimeoutMS: 10000,
      });
      console.log(
        `[db] Connected to MongoDB (database: "${mongoose.connection.name}", host: ${mongoose.connection.host})`,
      );
      return mongoose.connection;
    } catch (err) {
      console.error(`[db] Connection attempt ${attempt}/${MAX_ATTEMPTS} failed: ${err.message}`);
      if (attempt === MAX_ATTEMPTS) throw err;
      await sleep(BASE_DELAY_MS * 2 ** (attempt - 1));
    }
  }
  return null;
}

export async function disconnectDB() {
  await mongoose.connection.close();
  console.log('[db] MongoDB connection closed');
}

mongoose.connection.on('disconnected', () => console.warn('[db] MongoDB disconnected'));
mongoose.connection.on('reconnected', () => console.log('[db] MongoDB reconnected'));

const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
export const dbStatus = () => STATES[mongoose.connection.readyState] ?? 'unknown';
