import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';
import { z } from 'zod';

// server/ folder: relative paths in .env are resolved against it, not the current directory.
const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

dotenv.config({ path: path.join(SERVER_DIR, '.env'), quiet: true });

/**
 * All environment variables are validated once at startup.
 * If anything required is missing or malformed the server refuses to start
 * and prints exactly which variables need fixing (values are never printed).
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_URL: z.url().default('http://localhost:5173'),

  MONGODB_URI: z
    .string({ error: 'MONGODB_URI is required' })
    .min(1, 'MONGODB_URI is required')
    .refine((v) => v.startsWith('mongodb://') || v.startsWith('mongodb+srv://'), {
      message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    })
    .refine((v) => !/<[^>]*>/.test(v), {
      message: 'MONGODB_URI still contains a <placeholder>; replace it with the real password',
    }),
  MONGODB_DB_NAME: z.string().min(1).default('yantramitra_db'),

  JWT_SECRET: z
    .string({ error: 'JWT_SECRET is required' })
    .min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  AI_SERVICE_URL: z.url().default('http://127.0.0.1:8000'),
  INTERNAL_API_KEY: z
    .string({ error: 'INTERNAL_API_KEY is required (must match ai-service/.env)' })
    .min(32, 'INTERNAL_API_KEY must be at least 32 characters (must match ai-service/.env)'),
  // Long default: report generation (retrieval + web + LLM) can take a while.
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(120000),
  // Troubleshooting reports: web search + model retries can exceed the general timeout.
  REPORT_TIMEOUT_MS: z.coerce.number().int().min(10000).default(300000),
  // Reports generated at the same time (protects the free Gemini quota); others queue.
  MAX_CONCURRENT_REPORTS: z.coerce.number().int().min(1).max(10).default(2),
  // Analyses started per day (US Pacific day, when Gemini quotas reset); 0 = no limit.
  DAILY_REPORT_LIMIT: z.coerce.number().int().min(0).default(20),
  // Follow-up chat answers per day (each is one Gemini request); 0 = no limit.
  DAILY_CHAT_LIMIT: z.coerce.number().int().min(0).default(60),
  // One chat answer: retrieval + optional web + one model call (AI deadline is 90 s).
  CHAT_TIMEOUT_MS: z.coerce.number().int().min(10000).default(120000),

  UPLOAD_DIR: z.string().default('../storage/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(25),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n[config] Invalid environment configuration in server/.env:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('See server/.env.example for the expected variables.\n');
  process.exit(1);
}

const env = parsed.data;

const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  isDev: env.NODE_ENV === 'development',
  port: env.PORT,
  clientUrl: env.CLIENT_URL,
  mongo: { uri: env.MONGODB_URI, dbName: env.MONGODB_DB_NAME },
  jwt: { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN },
  bcryptSaltRounds: env.BCRYPT_SALT_ROUNDS,
  aiService: {
    url: env.AI_SERVICE_URL.replace(/\/+$/, ''),
    internalApiKey: env.INTERNAL_API_KEY,
    timeoutMs: env.AI_SERVICE_TIMEOUT_MS,
    reportTimeoutMs: env.REPORT_TIMEOUT_MS,
    maxConcurrentReports: env.MAX_CONCURRENT_REPORTS,
    dailyReportLimit: env.DAILY_REPORT_LIMIT,
    dailyChatLimit: env.DAILY_CHAT_LIMIT,
    chatTimeoutMs: env.CHAT_TIMEOUT_MS,
  },
  uploads: { dir: path.resolve(SERVER_DIR, env.UPLOAD_DIR), maxMb: env.MAX_UPLOAD_MB },
});

export default config;
