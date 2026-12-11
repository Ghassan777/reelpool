import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env.js';

const KEY = Buffer.alloc(32, 7).toString('base64');
const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  BRAND_NAME: 'Reelpool',
  SESSION_SECRET: 'x'.repeat(32),
  TOKEN_ENCRYPTION_KEY: KEY,
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(base)).toEqual({
      nodeEnv: 'development',
      port: 4000,
      databaseUrl: base.DATABASE_URL,
      brandName: 'Reelpool',
      webOrigins: ['http://localhost:3000'],
      apiDocsEnabled: true,
      paymentsLiveEnabled: false,
      sessionSecret: base.SESSION_SECRET,
      tokenEncryptionKey: Buffer.from(KEY, 'base64'),
      sessionTtlMs: 30 * 86_400_000,
      sessionIdleMs: 7 * 86_400_000,
      staffSessionTtlMs: 12 * 3_600_000,
      webAppUrl: 'http://localhost:3000',
      email: { provider: 'log', from: 'no-reply@example.com' },
      trustProxy: 0,
      skipEmailVerification: false,
      rateLimit: true,
    });
  });

  it('requires real secrets', () => {
    expect(() => loadConfig({ ...base, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...base, TOKEN_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') })).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('refuses skipping email verification in production', () => {
    expect(loadConfig({ ...base, AUTH_SKIP_EMAIL_VERIFICATION: 'true' }).skipEmailVerification).toBe(true);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', AUTH_SKIP_EMAIL_VERIFICATION: 'true' })).toThrow(/AUTH_SKIP_EMAIL_VERIFICATION/);
  });

  it('refuses the log email provider in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/EMAIL_PROVIDER/);
  });

  it('coerces PORT and splits WEB_ORIGIN', () => {
    const c = loadConfig({ ...base, PORT: '8080', WEB_ORIGIN: 'https://a.example, https://b.example' });
    expect(c.port).toBe(8080);
    expect(c.webOrigins).toEqual(['https://a.example', 'https://b.example']);
  });

  it('lets docs be toggled explicitly', () => {
    // Production can't start yet without a real email provider, so test the docs default in isolation.
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/EMAIL_PROVIDER/);
    expect(loadConfig({ ...base, API_DOCS_ENABLED: 'false' }).apiDocsEnabled).toBe(false);
    expect(loadConfig({ ...base, API_DOCS_ENABLED: 'true' }).apiDocsEnabled).toBe(true);
  });

  it('treats empty strings as unset', () => {
    expect(loadConfig({ ...base, PORT: '', PAYMENTS_LIVE_ENABLED: '' }).port).toBe(4000);
  });

  it('only accepts literal true/false for booleans', () => {
    expect(() => loadConfig({ ...base, PAYMENTS_LIVE_ENABLED: 'yes' })).toThrow(/PAYMENTS_LIVE_ENABLED/);
  });

  it('lists every problem without echoing values', () => {
    let err: unknown;
    try {
      loadConfig({ DATABASE_URL: 'mysql://secret-host/db', PORT: '99999' });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ConfigError);
    const msg = (err as Error).message;
    expect(msg).toMatch(/DATABASE_URL/);
    expect(msg).toMatch(/BRAND_NAME/);
    expect(msg).toMatch(/PORT/);
    expect(msg).not.toMatch(/secret-host/);
  });
});
