import { describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLE_KEYS, ROLES, permissionsFor, requiresMfa } from '../src/access.js';

describe('access catalogue', () => {
  it('every role grants only known permissions, without duplicates', () => {
    for (const key of ROLE_KEYS) {
      const perms = ROLES[key].permissions;
      expect(new Set(perms).size).toBe(perms.length);
      for (const p of perms) expect(PERMISSIONS).toContain(p);
    }
  });

  it('every permission is granted to at least one role', () => {
    const granted = permissionsFor(ROLE_KEYS);
    expect([...granted].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('staff roles require MFA and cannot be self-assigned', () => {
    for (const key of ['admin', 'super_admin'] as const) {
      expect(ROLES[key].requiresMfa).toBe(true);
      expect(ROLES[key].selfAssignable).toBe(false);
    }
    expect(ROLES.creator.selfAssignable && ROLES.business.selfAssignable).toBe(true);
  });

  it('super_admin can do everything admin can', () => {
    const admin = permissionsFor(['admin']);
    const superAdmin = permissionsFor(['super_admin']);
    for (const p of admin) expect(superAdmin.has(p)).toBe(true);
    expect(superAdmin.has('settings.update')).toBe(true);
    expect(admin.has('settings.update')).toBe(false);
  });

  it('unions permissions across roles and ignores unknown roles', () => {
    expect([...permissionsFor(['creator', 'business'])].sort()).toEqual(
      ['business.create', 'campaign.create', 'campaign.join', 'campaign.manage_own', 'submission.create'],
    );
    expect(permissionsFor(['ghost']).size).toBe(0);
  });

  it('requiresMfa fails closed for unknown roles', () => {
    expect(requiresMfa([])).toBe(false);
    expect(requiresMfa(['creator', 'business'])).toBe(false);
    expect(requiresMfa(['creator', 'admin'])).toBe(true);
    expect(requiresMfa(['ghost'])).toBe(true);
  });
});
