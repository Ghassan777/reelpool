import { describe, expect, it } from 'vitest';
import { computeEligibleViews, type ViewSnapshot } from '../src/eligible-views.js';

const d = (iso: string) => new Date(iso);
const snap = (iso: string, views: number, source: 'API' | 'MANUAL' = 'API'): ViewSnapshot => ({
  capturedAt: d(iso),
  views: BigInt(views),
  source,
});

describe('computeEligibleViews', () => {
  const window = { windowStart: d('2027-01-01T00:00:00Z'), windowEnd: d('2027-01-15T00:00:00Z') };

  it('counts only views gained inside the measurement window', () => {
    const r = computeEligibleViews({
      ...window,
      snapshots: [
        snap('2026-12-30T00:00:00Z', 5_000), // before window: ignored
        snap('2027-01-01T06:00:00Z', 6_000), // baseline
        snap('2027-01-10T00:00:00Z', 40_000),
        snap('2027-01-14T23:00:00Z', 52_000), // end
        snap('2027-01-20T00:00:00Z', 90_000), // after window: ignored
      ],
    });
    expect(r.eligibleViews).toBe(46_000n);
    expect(r.verification).toBe('API_VERIFIED');
  });

  it('subtracts views excluded by fraud review and never goes negative', () => {
    const snapshots = [snap('2027-01-02T00:00:00Z', 100), snap('2027-01-03T00:00:00Z', 1_100)];
    expect(computeEligibleViews({ ...window, snapshots, excludedViews: 400n }).eligibleViews).toBe(600n);
    expect(computeEligibleViews({ ...window, snapshots, excludedViews: 5_000n }).eligibleViews).toBe(0n);
  });

  it('marks results with any manual boundary snapshot as manually reviewed, not verified', () => {
    const r = computeEligibleViews({
      ...window,
      snapshots: [snap('2027-01-02T00:00:00Z', 0), snap('2027-01-14T00:00:00Z', 900, 'MANUAL')],
    });
    expect(r.verification).toBe('MANUALLY_REVIEWED');
  });

  it('returns zero and UNVERIFIED with no snapshots in the window', () => {
    const r = computeEligibleViews({ ...window, snapshots: [snap('2027-02-01T00:00:00Z', 1_000)] });
    expect(r).toEqual({ eligibleViews: 0n, baselineViews: null, endViews: null, verification: 'UNVERIFIED' });
  });

  it('freezes at the last snapshot when a video is deleted mid-campaign', () => {
    const r = computeEligibleViews({
      ...window,
      snapshots: [snap('2027-01-02T00:00:00Z', 1_000), snap('2027-01-05T00:00:00Z', 8_000)],
    });
    expect(r.eligibleViews).toBe(7_000n);
  });
});
