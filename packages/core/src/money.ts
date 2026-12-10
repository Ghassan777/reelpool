/**
 * Money is always an integer number of minor units (cents) held as bigint,
 * paired with an ISO 4217 currency code. Percentages are integer basis points
 * (1 bps = 0.01%, 10_000 bps = 100%). Floats never touch money.
 */
export type CurrencyCode = string; // ISO 4217, e.g. "USD"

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
export function formatMinor(amountMinor: bigint, currency: CurrencyCode, minorDigits = 2): string {
  const negative = amountMinor < 0n;
  const abs = negative ? -amountMinor : amountMinor;
  const base = 10n ** BigInt(minorDigits);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(minorDigits, '0');
  return `${negative ? '-' : ''}${whole.toString()}${minorDigits > 0 ? '.' + frac : ''} ${currency}`;
}
