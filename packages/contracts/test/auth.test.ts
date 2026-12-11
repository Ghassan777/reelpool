import { describe, expect, it } from 'vitest';
import { LoginRequestSchema, MfaCodeRequestSchema, RegisterRequestSchema } from '../src/index.js';

describe('auth schemas', () => {
  const valid = { email: '  Maya@Example.COM ', password: 'correct horse battery', accountType: 'creator', countryCode: 'lb' };

  it('normalises email and country code, defaults locale', () => {
    expect(RegisterRequestSchema.parse(valid)).toEqual({
      email: 'maya@example.com', password: 'correct horse battery', accountType: 'creator', countryCode: 'LB', locale: 'en',
    });
  });

  it('rejects short passwords and staff account types', () => {
    expect(RegisterRequestSchema.safeParse({ ...valid, password: 'short' }).success).toBe(false);
    expect(RegisterRequestSchema.safeParse({ ...valid, accountType: 'admin' }).success).toBe(false);
  });

  it('does not apply the new-password policy at login', () => {
    expect(LoginRequestSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });

  it('accepts only 6-digit codes', () => {
    expect(MfaCodeRequestSchema.safeParse({ code: ' 123456 ' }).success).toBe(true);
    expect(MfaCodeRequestSchema.safeParse({ code: '12345a' }).success).toBe(false);
  });
});
