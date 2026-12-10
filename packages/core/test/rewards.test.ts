import { describe, expect, it } from 'vitest';
import { calculateRewards, type RewardEntry } from '../src/rewards.js';

const NO_CAP = 10_000n;
const amounts = (r: ReturnType<typeof calculateRewards>) =>
  Object.fromEntries(r.allocations.map((a) => [a.id, a.amountMinor]));

describe('calculateRewards', () => {
  it('reproduces the spec table: 50k/30k/20k views share an $800 pool as $400/$240/$160', () => {
    const r = calculateRewards({
      poolMinor: 80_000n,
      maxShareBps: NO_CAP,
      minEligibleViews: 0n,
      entries: [
        { id: 'A', eligibleViews: 50_000n },
        { id: 'B', eligibleViews: 30_000n },
        { id: 'C', eligibleViews: 20_000n },
      ],
    });
    expect(amounts(r)).toEqual({ A: 40_000n, B: 24_000n, C: 16_000n });
    expect(r.unallocatedMinor).toBe(0n);
    expect(r.totalQualifiedViews).toBe(100_000n);
  });

  it('uses largest-remainder rounding with deterministic tie-breaks', () => {
    const r = calculateRewards({
      poolMinor: 100n,
      maxShareBps: NO_CAP,
      minEligibleViews: 0n,
      entries: [
        { id: 'c', eligibleViews: 1n },
        { id: 'a', eligibleViews: 1n },
        { id: 'b', eligibleViews: 1n },
      ],
    });
    expect(amounts(r)).toEqual({ a: 34n, b: 33n, c: 33n });
    expect(r.allocatedMinor).toBe(100n);
  });

  it('caps a dominant creator and redistributes, leaving unallocated pool when all are capped', () => {
    const r = calculateRewards({
      poolMinor: 1_000n,
      maxShareBps: 3_000n, // 30% cap = 300
      minEligibleViews: 0n,
      entries: [
        { id: 'viral', eligibleViews: 900n },
        { id: 'x', eligibleViews: 50n },
        { id: 'y', eligibleViews: 50n },
      ],
    });
    expect(amounts(r)).toEqual({ viral: 300n, x: 300n, y: 300n });
    expect(r.unallocatedMinor).toBe(100n);
    expect(r.allocations.every((a) => a.capped)).toBe(true);
  });

  it('caps only those above the cap and splits the rest proportionally', () => {
    const r = calculateRewards({
      poolMinor: 10_000n,
      maxShareBps: 3_000n, // cap 3000
      minEligibleViews: 0n,
      entries: [
        { id: 'big', eligibleViews: 6_000n },
        { id: 'm1', eligibleViews: 1_000n },
        { id: 'm2', eligibleViews: 1_000n },
        { id: 'm3', eligibleViews: 1_000n },
        { id: 'm4', eligibleViews: 1_000n },
      ],
    });
    expect(amounts(r)).toEqual({ big: 3_000n, m1: 1_750n, m2: 1_750n, m3: 1_750n, m4: 1_750n });
    expect(r.unallocatedMinor).toBe(0n);
  });

  it('excludes entries below the minimum views threshold', () => {
    const r = calculateRewards({
      poolMinor: 1_000n,
      maxShareBps: NO_CAP,
      minEligibleViews: 1_000n,
      entries: [
        { id: 'ok', eligibleViews: 5_000n },
        { id: 'small', eligibleViews: 999n },
      ],
    });
    expect(amounts(r)).toEqual({ ok: 1_000n, small: 0n });
    expect(r.allocations.find((a) => a.id === 'small')?.qualified).toBe(false);
  });

  it('returns the whole pool as unallocated when there are no eligible views', () => {
    const r = calculateRewards({
      poolMinor: 80_000n,
      maxShareBps: NO_CAP,
      minEligibleViews: 0n,
      entries: [{ id: 'a', eligibleViews: 0n }],
    });
    expect(r.allocatedMinor).toBe(0n);
    expect(r.unallocatedMinor).toBe(80_000n);
  });

  it('handles an empty campaign', () => {
    const r = calculateRewards({ poolMinor: 500n, maxShareBps: NO_CAP, minEligibleViews: 0n, entries: [] });
    expect(r.unallocatedMinor).toBe(500n);
  });

  it('rejects duplicate entries and negative views', () => {
    const base = { poolMinor: 100n, maxShareBps: NO_CAP, minEligibleViews: 0n };
    expect(() =>
      calculateRewards({ ...base, entries: [{ id: 'a', eligibleViews: 1n }, { id: 'a', eligibleViews: 2n }] }),
    ).toThrow(/Duplicate/);
    expect(() => calculateRewards({ ...base, entries: [{ id: 'a', eligibleViews: -1n }] })).toThrow(RangeError);
  });

  it('is order-independent and reproducible (same hash, same result)', () => {
    const entries: RewardEntry[] = [
      { id: 'a', eligibleViews: 123n },
      { id: 'b', eligibleViews: 456n },
      { id: 'c', eligibleViews: 789n },
    ];
    const r1 = calculateRewards({ poolMinor: 9_999n, maxShareBps: 5_000n, minEligibleViews: 0n, entries });
    const r2 = calculateRewards({
      poolMinor: 9_999n,
      maxShareBps: 5_000n,
      minEligibleViews: 0n,
      entries: [...entries].reverse(),
    });
    expect(r2).toEqual(r1);
    expect(r1.inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('holds its invariants over 2,000 random campaigns', () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % n;
    };
    for (let i = 0; i < 2_000; i++) {
      const count = rand(30);
      const entries: RewardEntry[] = Array.from({ length: count }, (_, k) => ({
        id: `e${k}`,
        eligibleViews: BigInt(rand(5) === 0 ? 0 : rand(1_000_000)),
      }));
      const poolMinor = BigInt(rand(10_000_000));
      const maxShareBps = BigInt(1 + rand(10_000));
      const minEligibleViews = BigInt(rand(3) === 0 ? rand(50_000) : 0);
      const r = calculateRewards({ poolMinor, maxShareBps, minEligibleViews, entries });
      const cap = (poolMinor * maxShareBps) / 10_000n;

      expect(r.allocatedMinor + r.unallocatedMinor).toBe(poolMinor);
      expect(r.unallocatedMinor >= 0n).toBe(true);
      for (const a of r.allocations) {
        expect(a.amountMinor >= 0n && a.amountMinor <= cap).toBe(true);
        if (!a.qualified) expect(a.amountMinor).toBe(0n);
      }
      const anyUncapped = r.allocations.some((a) => a.qualified && !a.capped);
      if (anyUncapped && r.totalQualifiedViews > 0n) expect(r.unallocatedMinor).toBe(0n);
    }
  });
});
