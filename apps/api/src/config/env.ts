import { z } from 'zod';

const booleanString = z.enum(['true', 'false']).transform((v) => v === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' }),
  BRAND_NAME: z.string().trim().min(1),
  /** Comma-separated origins allowed to call the API with credentials (the web app). */
  WEB_ORIGIN: z
    .string()
    .default('http://localhost:3000')
    .transform((v) => v.split(',').map((o) => o.trim()).filter(Boolean))
    .pipe(z.array(z.url()).min(1)),
  /** OpenAPI docs at /docs. Defaults to on outside production. */
  API_DOCS_ENABLED: booleanString.optional(),
  /** Stays false until legal sign-off (ADR 0004). Nothing processes live payments yet. */
  PAYMENTS_LIVE_ENABLED: booleanString.default(false),

  /** HMAC key for session and email-token hashes. Rotating it signs everyone out. */
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters (openssl rand -base64 32)'),
  /** 32 bytes, base64. Encrypts TOTP secrets at rest (AES-256-GCM). */
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64 (openssl rand -base64 32)'),
  /** Absolute session lifetime, and idle timeout, for creators and businesses. */
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  /** Absolute session lifetime for staff (roles that require MFA). */
  STAFF_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  /** Public URL of the web app; used to build links in emails. */
  WEB_APP_URL: z.url().default('http://localhost:3000'),
  /** `log` prints emails to the API log (development only). No real provider is integrated yet. */
  EMAIL_PROVIDER: z.enum(['log']).default('log'),
  EMAIL_FROM: z.email().default('no-reply@example.com'),
  /**
   * Development only: new accounts are verified at sign-up and pending ones at login, with no email.
   * For while no email provider exists (decision 2026-12-11). Refused in production.
   */
  AUTH_SKIP_EMAIL_VERIFICATION: booleanString.default(false),
  /** Number of reverse proxies in front of the API, so req.ip is the real client IP. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
}).superRefine((e, ctx) => {
  if (e.NODE_ENV === 'production' && e.AUTH_SKIP_EMAIL_VERIFICATION) {
    ctx.addIssue({ code: 'custom', path: ['AUTH_SKIP_EMAIL_VERIFICATION'], message: 'must be false in production' });
  }
  if (e.NODE_ENV === 'production' && e.EMAIL_PROVIDER === 'log') {
    ctx.addIssue({ code: 'custom', path: ['EMAIL_PROVIDER'], message: 'log is for development only; configure a real provider' });
  }
});

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  brandName: string;
  webOrigins: string[];
  apiDocsEnabled: boolean;
  paymentsLiveEnabled: boolean;
  sessionSecret: string;
  tokenEncryptionKey: Buffer;
  sessionTtlMs: number;
  sessionIdleMs: number;
  staffSessionTtlMs: number;
  webAppUrl: string;
  email: { provider: 'log'; from: string };
  trustProxy: number;
  /** Development only (refused in production): accounts are verified without email. */
  skipEmailVerification: boolean;
  /** Always true from the environment; only tests may turn it off. */
  rateLimit: boolean;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/**
 * Parses and validates the environment once at startup. Fails fast with every problem listed.
 * The message names the variables but never echoes their values (they may be secrets).
 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  // Treat empty strings (e.g. `SESSION_SECRET=` in .env) as unset so defaults apply.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const result = EnvSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new ConfigError(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  const e = result.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    brandName: e.BRAND_NAME,
    webOrigins: e.WEB_ORIGIN,
    apiDocsEnabled: e.API_DOCS_ENABLED ?? e.NODE_ENV !== 'production',
    paymentsLiveEnabled: e.PAYMENTS_LIVE_ENABLED,
    sessionSecret: e.SESSION_SECRET,
    tokenEncryptionKey: Buffer.from(e.TOKEN_ENCRYPTION_KEY, 'base64'),
    sessionTtlMs: e.SESSION_TTL_DAYS * DAY_MS,
    sessionIdleMs: e.SESSION_IDLE_DAYS * DAY_MS,
    staffSessionTtlMs: e.STAFF_SESSION_TTL_HOURS * HOUR_MS,
    webAppUrl: e.WEB_APP_URL.replace(/\/+$/, ''),
    email: { provider: e.EMAIL_PROVIDER, from: e.EMAIL_FROM },
    trustProxy: e.TRUST_PROXY,
    skipEmailVerification: e.AUTH_SKIP_EMAIL_VERIFICATION,
    rateLimit: true,
  };
}
