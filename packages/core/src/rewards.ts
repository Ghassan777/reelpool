import { createHash } from 'node:crypto';
import { BPS_DENOMINATOR, assertBps, assertNonNegative } from './money.js';

/** Bump when the algorithm changes; stored with every calculation. */
export const REWARD_ALGORITHM_VERSION = 'pro-rata-capped-v1';

export interface RewardEntry {
  /** Stable id (submission or participation id). Used for deterministic tie-breaks. */
  readonly id: string;
  /** Verified eligible views. Rejected/fraudulent entries must be excluded by the caller or set to 0. */
  readonly eligibleViews: bigint;
}

export interface RewardInput {
  readonly poolMinor: bigint;
  readonly entries: readonly RewardEntry[];
  /** Max share of the pool any one entry may receive, in bps. 10000 = no cap. */
  readonly maxShareBps: bigint;
  /** Entries below this many eligible views receive nothing. */
  readonly minEligibleViews: bigint;
}

export interface RewardAllocation {
  readonly id: string;
  readonly eligibleViews: bigint;
  readonly amountMinor: bigint;
  readonly capped: boolean;
  readonly qualified: boolean;
}

export interface RewardResult {
  readonly algorithmVersion: string;
  readonly inputHash: string;
  readonly poolMinor: bigint;
  readonly totalQualifiedViews: bigint;
  readonly allocatedMinor: bigint;
  /** Pool left unallocated (zero views, or everyone capped). Never platform revenue. */
  readonly unallocatedMinor: bigint;
  readonly allocations: readonly RewardAllocation[];
}

/**
 * Proportional reward distribution with a per-entry cap and a minimum-views threshold.
 *
 * 1. Entries below minEligibleViews do not qualify.
 * 2. Water-filling: any entry whose proportional share would exceed the cap gets
 *    exactly the cap and is removed; the remaining pool is re-split among the rest.
 *    Repeat until nobody exceeds the cap.
 * 3. Remaining entries get floor(views * pool / totalViews). Leftover minor units
 *    (at most one per entry) go to the largest fractional remainders, ties broken by
 *    more views, then id ascending. Result is fully deterministic.
 * 4. If every qualified entry is capped or there are no qualified views, the rest of
 *    the pool is reported as unallocated for refund or rollover.
 *
 * Pure function: same input always gives the same output and the same inputHash.
 */
export function calculateRewards(input: RewardInput): RewardResult {
  const { poolMinor, entries, maxShareBps, minEligibleViews } = input;
  assertNonNegative(poolMinor, 'poolMinor');
  assertBps(maxShareBps, 'maxShareBps');
  assertNonNegative(minEligibleViews, 'minEligibleViews');

  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.id)) throw new Error(`Duplicate reward entry id: ${e.id}`);
    seen.add(e.id);
    assertNonNegative(e.eligibleViews, `eligibleViews[${e.id}]`);
  }

  const sorted = [...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const qualified = sorted.filter((e) => e.eligibleViews > 0n && e.eligibleViews >= minEligibleViews);
  const cap = (poolMinor * maxShareBps) / BPS_DENOMINATOR;

  const amounts = new Map<string, bigint>();
  const cappedIds = new Set<string>();
  let remainingPool = poolMinor;
  let active = qualified;

  // Water-filling for the cap.
  for (;;) {
    const totalViews = active.reduce((s, e) => s + e.eligibleViews, 0n);
    if (totalViews === 0n) break;
    const over = active.filter((e) => e.eligibleViews * remainingPool > cap * totalViews);
    if (over.length === 0) break;
    for (const e of over) {
      amounts.set(e.id, cap);
      cappedIds.add(e.id);
      remainingPool -= cap;
    }
    active = active.filter((e) => !cappedIds.has(e.id));
  }

  // Proportional split of what remains, largest-remainder rounding.
  const totalActiveViews = active.reduce((s, e) => s + e.eligibleViews, 0n);
  if (totalActiveViews > 0n) {
    const parts = active.map((e) => {
      const numerator = e.eligibleViews * remainingPool;
      return { e, floor: numerator / totalActiveViews, remainder: numerator % totalActiveViews };
    });
    let leftover = remainingPool - parts.reduce((s, p) => s + p.floor, 0n);
    parts.sort((a, b) => {
      if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
      if (a.e.eligibleViews !== b.e.eligibleViews) return a.e.eligibleViews > b.e.eligibleViews ? -1 : 1;
      return a.e.id < b.e.id ? -1 : 1;
    });
    for (const p of parts) {
      let amount = p.floor;
      if (leftover > 0n && p.remainder > 0n) {
        amount += 1n;
        leftover -= 1n;
      }
      amounts.set(p.e.id, amount);
    }
    if (leftover !== 0n) throw new Error('Invariant violated: rounding leftover not fully distributed');
  }

  const qualifiedIds = new Set(qualified.map((e) => e.id));
  const allocations: RewardAllocation[] = sorted.map((e) => ({
    id: e.id,
    eligibleViews: e.eligibleViews,
    amountMinor: amounts.get(e.id) ?? 0n,
    capped: cappedIds.has(e.id),
    qualified: qualifiedIds.has(e.id),
  }));
  const allocatedMinor = allocations.reduce((s, a) => s + a.amountMinor, 0n);
  if (allocatedMinor > poolMinor) throw new Error('Invariant violated: allocated more than the pool');
  for (const a of allocations) {
    if (a.amountMinor > cap) throw new Error(`Invariant violated: ${a.id} exceeds cap`);
  }

  return {
    algorithmVersion: REWARD_ALGORITHM_VERSION,
    inputHash: hashRewardInput(input),
    poolMinor,
    totalQualifiedViews: qualified.reduce((s, e) => s + e.eligibleViews, 0n),
    allocatedMinor,
    unallocatedMinor: poolMinor - allocatedMinor,
    allocations,
  };
}

/** Canonical SHA-256 of the input, independent of entry order. Stored for audit and replay. */
export function hashRewardInput(input: RewardInput): string {
  const canonical = {
    v: REWARD_ALGORITHM_VERSION,
    pool: input.poolMinor.toString(),
    maxShareBps: input.maxShareBps.toString(),
    minViews: input.minEligibleViews.toString(),
    entries: [...input.entries]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((e) => [e.id, e.eligibleViews.toString()]),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
