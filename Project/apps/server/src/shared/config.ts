import { z } from 'zod';

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    if (!value) return undefined;
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    return undefined;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z
    .string()
    .default('postgres://chess:chess_dev_password@127.0.0.1:5433/chess_review'),
  JWT_SECRET: z.string().optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  APP_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: booleanFromEnv,
  AUTO_MIGRATE: booleanFromEnv,
  EMAIL_PROVIDER: z.enum(['console', 'resend', 'smtp']).default('console'),
  EMAIL_FROM: z.string().default('Chess Review <no-reply@chessreview.local>'),
  RESEND_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  AI_PROXY_ENABLED: booleanFromEnv,
  OPENAI_OAUTH_CLIENT_ID: z.string().optional(),
  OPENAI_OAUTH_AUTHORIZE_URL: z.string().url().default('https://auth.openai.com/oauth/authorize'),
  OPENAI_OAUTH_TOKEN_URL: z.string().url().default('https://auth.openai.com/oauth/token'),
  OPENAI_OAUTH_SCOPES: z.string().default('openid profile model.request'),
});

export interface ServerConfig {
  NODE_ENV: 'development' | 'test' | 'production';
  HOST: string;
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_DAYS: number;
  APP_ORIGIN: string;
  COOKIE_SECURE: boolean;
  AUTO_MIGRATE: boolean;
  EMAIL_PROVIDER: 'console' | 'resend' | 'smtp';
  EMAIL_FROM: string;
  RESEND_API_KEY?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: number;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  AI_PROXY_ENABLED: boolean;
  OPENAI_OAUTH_CLIENT_ID?: string;
  OPENAI_OAUTH_AUTHORIZE_URL: string;
  OPENAI_OAUTH_TOKEN_URL: string;
  OPENAI_OAUTH_SCOPES: string;
}

const DEV_FALLBACK_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-in-production-32chars';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = envSchema.parse(env);

  if (parsed.NODE_ENV === 'production') {
    if (!parsed.JWT_SECRET || parsed.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be set and at least 32 characters in production.');
    }
    if (!env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set in production.');
    }
  }

  return {
    NODE_ENV: parsed.NODE_ENV,
    HOST: parsed.HOST,
    PORT: parsed.PORT,
    DATABASE_URL: parsed.DATABASE_URL,
    JWT_SECRET: parsed.JWT_SECRET && parsed.JWT_SECRET.length >= 16
      ? parsed.JWT_SECRET
      : DEV_FALLBACK_JWT_SECRET,
    JWT_ACCESS_TTL_SECONDS: parsed.JWT_ACCESS_TTL_SECONDS,
    REFRESH_TOKEN_TTL_DAYS: parsed.REFRESH_TOKEN_TTL_DAYS,
    APP_ORIGIN: parsed.APP_ORIGIN,
    COOKIE_SECURE: parsed.COOKIE_SECURE ?? parsed.NODE_ENV === 'production',
    AUTO_MIGRATE: parsed.AUTO_MIGRATE ?? true,
    EMAIL_PROVIDER: parsed.EMAIL_PROVIDER,
    EMAIL_FROM: parsed.EMAIL_FROM,
    RESEND_API_KEY: parsed.RESEND_API_KEY,
    SMTP_HOST: parsed.SMTP_HOST,
    SMTP_PORT: parsed.SMTP_PORT,
    SMTP_USER: parsed.SMTP_USER,
    SMTP_PASS: parsed.SMTP_PASS,
    AI_PROXY_ENABLED: parsed.AI_PROXY_ENABLED ?? true,
    OPENAI_OAUTH_CLIENT_ID: parsed.OPENAI_OAUTH_CLIENT_ID?.trim() || undefined,
    OPENAI_OAUTH_AUTHORIZE_URL: parsed.OPENAI_OAUTH_AUTHORIZE_URL,
    OPENAI_OAUTH_TOKEN_URL: parsed.OPENAI_OAUTH_TOKEN_URL,
    OPENAI_OAUTH_SCOPES: parsed.OPENAI_OAUTH_SCOPES,
  };
}
