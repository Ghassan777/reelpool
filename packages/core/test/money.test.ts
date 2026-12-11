import { describe, expect, it } from 'vitest';
import {
  assertSupportedCurrency,
  formatMinor,
  isSupportedCurrency,
  PLATFORM_CURRENCY,
  splitBudget,
} from '../src/money.js';

describe('splitBudget', () => {
  it('matches the spec example: $1,000 at 20% gives $200 fee and $800 pool', () => {
    const s = splitBudget(100_000n, 2_000n);
    expect(s.commissionMinor).toBe(20_000n);
    expect(s.poolMinor).toBe(80_000n);
  });

  it('rounds commission down so the fractional cent goes to creators', () => {
    const s = splitBudget(999n, 1_250n); // 12.5% of 9.99
    expect(s.commissionMinor).toBe(124n);
    expect(s.poolMinor).toBe(875n);
    expect(s.commissionMinor + s.poolMinor).toBe(999n);
  });

  it('rejects invalid commission and negative budgets', () => {
    expect(() => splitBudget(100n, 10_001n)).toThrow(RangeError);
    expect(() => splitBudget(100n, -1n)).toThrow(RangeError);
    expect(() => splitBudget(-1n, 100n)).toThrow(RangeError);
  });
});

describe('formatMinor', () => {
  it('formats without floating point', () => {
    expect(formatMinor(80_000n, 'USD')).toBe('800.00 USD');
    expect(formatMinor(5n, 'USD')).toBe('0.05 USD');
    expect(formatMinor(-1234n, 'USD')).toBe('-12.34 USD');
  });
});

describe('currency', () => {
  it('is USD only', () => {
    expect(PLATFORM_CURRENCY).toBe('USD');
    expect(isSupportedCurrency('USD')).toBe(true);
    expect(isSupportedCurrency('LBP')).toBe(false);
    expect(isSupportedCurrency('usd')).toBe(false);
  });
  it('rejects unsupported currencies', () => {
    expect(() => assertSupportedCurrency('LBP')).toThrow(RangeError);
    expect(() => formatMinor(100n, 'EUR' as never)).toThrow(RangeError);
  });
  it('formats in USD by default', () => {
    expect(formatMinor(80_000n)).toBe('800.00 USD');
  });
});
