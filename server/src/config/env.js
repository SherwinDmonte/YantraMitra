import dotenv from 'dotenv';

dotenv.config({ quiet: true });

// Phase 1: minimal configuration. Phase 2 adds validation for MongoDB, JWT, etc.
const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
};

export default config;
