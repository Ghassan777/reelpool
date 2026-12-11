import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', BRAND_NAME: 'Reelpool' };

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
    });
  });

  it('coerces PORT and splits WEB_ORIGIN', () => {
    const c = loadConfig({ ...base, PORT: '8080', WEB_ORIGIN: 'https://a.example, https://b.example' });
    expect(c.port).toBe(8080);
    expect(c.webOrigins).toEqual(['https://a.example', 'https://b.example']);
  });

  it('turns docs off by default in production, but allows opting in', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).apiDocsEnabled).toBe(false);
    expect(loadConfig({ ...base, NODE_ENV: 'production', API_DOCS_ENABLED: 'true' }).apiDocsEnabled).toBe(true);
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
