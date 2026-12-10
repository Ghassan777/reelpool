/** Where a view count came from. Only API snapshots may be shown as "Verified". */
export type SnapshotSource = 'API' | 'MANUAL';

export interface ViewSnapshot {
  readonly capturedAt: Date;
  readonly views: bigint;
  readonly source: SnapshotSource;
}

export interface EligibleViewsInput {
  readonly snapshots: readonly ViewSnapshot[];
  /** Views are counted from the first snapshot at or after this time (submission approval). */
  readonly windowStart: Date;
  /** Views after this time do not count. */
  readonly windowEnd: Date;
  /** Views removed by fraud review (e.g. a detected bot spike). */
  readonly excludedViews?: bigint;
}

export type VerificationLevel = 'API_VERIFIED' | 'MANUALLY_REVIEWED' | 'UNVERIFIED';

export interface EligibleViewsResult {
  readonly eligibleViews: bigint;
  readonly baselineViews: bigint | null;
  readonly endViews: bigint | null;
  readonly verification: VerificationLevel;
}

/**
 * Eligible views = views at the last snapshot inside the window
 *                - views at the first snapshot inside the window (the baseline)
 *                - excluded views, floored at zero.
 *
 * Platforms only return lifetime totals, so the difference between two timestamped
 * snapshots is the only defensible measure of views gained during the campaign.
 * If a video is deleted, later snapshots stop and the count freezes at the last one.
 * Verification is API_VERIFIED only if both boundary snapshots came from the API.
 */
export function computeEligibleViews(input: EligibleViewsInput): EligibleViewsResult {
  const { windowStart, windowEnd } = input;
  if (windowEnd < windowStart) throw new RangeError('windowEnd is before windowStart');
  const inWindow = input.snapshots
    .filter((s) => s.capturedAt >= windowStart && s.capturedAt <= windowEnd)
    .sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  if (!first || !last) {
    return { eligibleViews: 0n, baselineViews: null, endViews: null, verification: 'UNVERIFIED' };
  }

  const gained = last.views - first.views;
  const excluded = input.excludedViews ?? 0n;
  if (excluded < 0n) throw new RangeError('excludedViews must be >= 0');
  const eligible = gained - excluded;

  const verification: VerificationLevel =
    first.source === 'API' && last.source === 'API' ? 'API_VERIFIED' : 'MANUALLY_REVIEWED';

  return {
    eligibleViews: eligible > 0n ? eligible : 0n,
    baselineViews: first.views,
    endViews: last.views,
    verification,
  };
}
