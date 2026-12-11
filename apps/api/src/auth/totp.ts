import { Secret, TOTP } from 'otpauth';

const PERIOD_SECONDS = 30;
/** Accept the previous and next 30-second code too, for clock drift. */
const WINDOW = 1;

export function newTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

function totp(secretBase32: string, issuer: string, label: string): TOTP {
  return new TOTP({ issuer, label, algorithm: 'SHA1', digits: 6, period: PERIOD_SECONDS, secret: Secret.fromBase32(secretBase32) });
}

export function totpUri(secretBase32: string, issuer: string, email: string): string {
  return totp(secretBase32, issuer, email).toString();
}

/**
 * Returns the time step the code belongs to, or null if it is wrong. The caller must reject
 * a step at or below the last accepted one, so a code can't be replayed.
 */
export function matchTotp(secretBase32: string, code: string, nowMs: number = Date.now()): number | null {
  const delta = totp(secretBase32, 'x', 'x').validate({ token: code, timestamp: nowMs, window: WINDOW });
  if (delta === null) return null;
  return Math.floor(nowMs / 1000 / PERIOD_SECONDS) + delta;
}

/** For tests and enrolment checks. */
export function totpCodeAt(secretBase32: string, nowMs: number): string {
  return totp(secretBase32, 'x', 'x').generate({ timestamp: nowMs });
}
