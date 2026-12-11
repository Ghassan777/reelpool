/**
 * Money is always an integer number of minor units (cents) held as bigint,
 * paired with an ISO 4217 currency code. Percentages are integer basis points
 * (1 bps = 0.01%, 10_000 bps = 100%). Floats never touch money.
 *
 * The platform is USD only. The currency code is still carried on every amount
 * so adding a currency later (e.g. AED, SAR) means extending this list and the
 * SQL CHECK constraints, not reshaping data. See docs/adr/0005-usd-only.md.
 */
export const SUPPORTED_CURRENCIES = ['USD'] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];
export const PLATFORM_CURRENCY: CurrencyCode = 'USD';

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(code);
}

/** Reject any currency the platform does not support. Use at every input boundary. */
export function assertSupportedCurrency(code: string): asserts code is CurrencyCode {
  if (!isSupportedCurrency(code)) {
    throw new RangeError(`unsupported currency ${JSON.stringify(code)}; supported: ${SUPPORTED_CURRENCIES.join(', ')}`);
  }
}

export interface Money {
  readonly amountMinor: bigint;
  readonly currency: CurrencyCode;
}

export const BPS_DENOMINATOR = 10_000n;

export function assertBps(bps: bigint, name = 'bps'): void {
  if (bps < 0n || bps > BPS_DENOMINATOR) {
    throw new RangeError(`${name} must be between 0 and 10000, got ${bps}`);
  }
}

export function assertNonNegative(value: bigint, name: string): void {
  if (value < 0n) throw new RangeError(`${name} must be >= 0, got ${value}`);
}

export interface BudgetSplit {
  readonly budgetMinor: bigint;
  readonly commissionBps: bigint;
  readonly commissionMinor: bigint;
  readonly poolMinor: bigint;
}

/**
 * Split a campaign budget into platform commission and creator reward pool.
 * Rounding rule: commission is rounded DOWN, so any fractional cent goes to
 * the creator pool. commission + pool always equals budget exactly.
 */
export function splitBudget(budgetMinor: bigint, commissionBps: bigint): BudgetSplit {
  assertNonNegative(budgetMinor, 'budgetMinor');
  assertBps(commissionBps, 'commissionBps');
  const commissionMinor = (budgetMinor * commissionBps) / BPS_DENOMINATOR;
  return {
    budgetMinor,
    commissionBps,
    commissionMinor,
    poolMinor: budgetMinor - commissionMinor,
  };
}

/** Format minor units for display only. Never parse the result back. */
export function formatMinor(amountMinor: bigint, currency: CurrencyCode = PLATFORM_CURRENCY, minorDigits = 2): string {
  assertSupportedCurrency(currency);
  const negative = amountMinor < 0n;
  const abs = negative ? -amountMinor : amountMinor;
  const base = 10n ** BigInt(minorDigits);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(minorDigits, '0');
  return `${negative ? '-' : ''}${whole.toString()}${minorDigits > 0 ? '.' + frac : ''} ${currency}`;
}
