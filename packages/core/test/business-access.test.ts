import { describe, expect, it } from 'vitest';
import { BUSINESS_ACTIONS, canInBusiness, keepsAnOwner } from '../src/business-access.js';

describe('business access', () => {
  it('owners can do everything', () => {
    for (const a of BUSINESS_ACTIONS) expect(canInBusiness('OWNER', a)).toBe(true);
  });

  it('managers run the business but not the team', () => {
    expect(canInBusiness('MANAGER', 'profile.update')).toBe(true);
    expect(canInBusiness('MANAGER', 'campaign.manage')).toBe(true);
    expect(canInBusiness('MANAGER', 'team.manage')).toBe(false);
  });

  it('viewers only view; non-members nothing', () => {
    expect(BUSINESS_ACTIONS.filter((a) => canInBusiness('VIEWER', a))).toEqual(['view']);
    expect(canInBusiness(null, 'view')).toBe(false);
  });

  it('never lets the last owner go', () => {
    expect(keepsAnOwner(1, 'OWNER', null)).toBe(false);
    expect(keepsAnOwner(1, 'OWNER', 'MANAGER')).toBe(false);
    expect(keepsAnOwner(2, 'OWNER', null)).toBe(true);
    expect(keepsAnOwner(1, 'OWNER', 'OWNER')).toBe(true);
    expect(keepsAnOwner(1, 'MANAGER', null)).toBe(true);
  });
});
