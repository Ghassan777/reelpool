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
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  brandName: string;
  webOrigins: string[];
  apiDocsEnabled: boolean;
  paymentsLiveEnabled: boolean;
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
  };
}
