import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_TRANSITIONS,
  InvalidCampaignTransitionError,
  acceptsSubmissions,
  assertTransition,
} from '../src/campaign-state.js';

describe('campaign state machine', () => {
  it('walks the happy path', () => {
    const path = [
      'DRAFT', 'PENDING_REVIEW', 'PENDING_PAYMENT', 'SCHEDULED', 'ACTIVE', 'SUBMISSIONS_CLOSED',
      'MEASURING', 'UNDER_VERIFICATION', 'REWARDS_FINALISED', 'PAYOUTS_PROCESSING', 'COMPLETED',
    ] as const;
    for (let i = 1; i < path.length; i++) expect(() => assertTransition(path[i - 1]!, path[i]!)).not.toThrow();
  });

  it('blocks skipping payment and reopening finished campaigns', () => {
    expect(() => assertTransition('DRAFT', 'ACTIVE')).toThrow(InvalidCampaignTransitionError);
    expect(() => assertTransition('COMPLETED', 'ACTIVE')).toThrow(InvalidCampaignTransitionError);
    expect(() => assertTransition('ACTIVE', 'CANCELLED')).toThrow(InvalidCampaignTransitionError);
  });

  it('only accepts submissions while active', () => {
    expect(CAMPAIGN_STATUSES.filter(acceptsSubmissions)).toEqual(['ACTIVE']);
  });

  it('only references known statuses', () => {
    for (const targets of Object.values(CAMPAIGN_TRANSITIONS)) {
      for (const t of targets) expect(CAMPAIGN_STATUSES).toContain(t);
    }
  });
});
