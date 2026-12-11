import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, hashPassword, hashToken, randomToken, verifyAgainstDummy, verifyPassword } from '../src/auth/crypto.js';
import { matchTotp, newTotpSecret, totpCodeAt, totpUri } from '../src/auth/totp.js';

const KEY = Buffer.alloc(32, 3);

describe('tokens', () => {
  it('are 256-bit, URL-safe and unique', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('hash deterministically per secret', () => {
    expect(hashToken('s1', 't')).toBe(hashToken('s1', 't'));
    expect(hashToken('s1', 't')).not.toBe(hashToken('s2', 't'));
  });
});

describe('passwords (argon2id)', () => {
  it('verifies the right password only', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(h, 'wrong horse battery')).toBe(false);
  });

  it('treats a malformed hash as a mismatch, and the dummy check always fails', async () => {
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
    expect(await verifyAgainstDummy('anything')).toBe(false);
  });
});

describe('secret encryption (AES-256-GCM)', () => {
  it('round-trips with a fresh IV each time', () => {
    const a = encryptSecret(KEY, 'JBSWY3DPEHPK3PXP');
    const b = encryptSecret(KEY, 'JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(decryptSecret(KEY, a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('rejects tampering and the wrong key', () => {
    const enc = encryptSecret(KEY, 'secret');
    const parts = enc.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decryptSecret(KEY, parts.join('.'))).toThrow();
    expect(() => decryptSecret(Buffer.alloc(32, 4), enc)).toThrow();
    expect(() => decryptSecret(KEY, 'v0.a.b.c')).toThrow(/format/);
  });
});

describe('TOTP', () => {
  const secret = newTotpSecret();
  const t = Date.UTC(2026, 11, 11, 12, 0, 0);
  const step = Math.floor(t / 30_000);

  it('matches the current code and returns its time step', () => {
    expect(matchTotp(secret, totpCodeAt(secret, t), t)).toBe(step);
  });

  it('allows one step of clock drift either way, not two', () => {
    expect(matchTotp(secret, totpCodeAt(secret, t - 30_000), t)).toBe(step - 1);
    expect(matchTotp(secret, totpCodeAt(secret, t + 30_000), t)).toBe(step + 1);
    expect(matchTotp(secret, totpCodeAt(secret, t - 90_000), t)).toBeNull();
  });

  it('rejects wrong codes', () => {
    const right = totpCodeAt(secret, t);
    const wrong = String((Number(right) + 1) % 1_000_000).padStart(6, '0');
    expect(matchTotp(secret, wrong, t)).toBeNull();
  });

  it('builds an otpauth URI with issuer and account', () => {
    const uri = totpUri(secret, 'Reelpool', 'admin@example.com');
    expect(uri).toMatch(/^otpauth:\/\/totp\/Reelpool:admin%40example\.com\?/);
    expect(uri).toContain(`secret=${secret}`);
  });
});
