/**
 * Role and permission catalogue: the single source of truth. The seed script syncs it into the
 * Role / Permission / RolePermission tables; guards check permission keys, never role names.
 * Adding a permission = add it here, grant it to roles, run the seed.
 */

export const PERMISSIONS = [
  // creators
  'campaign.join',
  'submission.create',
  // businesses
  'business.create',
  'campaign.create',
  'campaign.manage_own',
  // operations (admin)
  'campaign.approve',
  'submission.review',
  'fraud.review',
  'payment.confirm',
  'payout.mark_paid',
  'audit.read',
  // platform owner (super_admin)
  'settings.update',
  'user.role.grant',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_KEYS = ['creator', 'business', 'admin', 'super_admin'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export interface RoleDefinition {
  key: RoleKey;
  name: string;
  /** Holders must pass TOTP on every session before using any protected route. */
  requiresMfa: boolean;
  /** Can a user pick this role when signing up? Staff roles are granted, never self-assigned. */
  selfAssignable: boolean;
  permissions: readonly Permission[];
}

const ADMIN_PERMISSIONS = [
  'campaign.approve',
  'submission.review',
  'fraud.review',
  'payment.confirm',
  'payout.mark_paid',
  'audit.read',
] as const satisfies readonly Permission[];

export const ROLES: Readonly<Record<RoleKey, RoleDefinition>> = {
  creator: {
    key: 'creator',
    name: 'Creator',
    requiresMfa: false,
    selfAssignable: true,
    permissions: ['campaign.join', 'submission.create'],
  },
  business: {
    key: 'business',
    name: 'Business',
    requiresMfa: false,
    selfAssignable: true,
    permissions: ['business.create', 'campaign.create', 'campaign.manage_own'],
  },
  admin: {
    key: 'admin',
    name: 'Admin',
    requiresMfa: true,
    selfAssignable: false,
    permissions: ADMIN_PERMISSIONS,
  },
  super_admin: {
    key: 'super_admin',
    name: 'Super admin',
    requiresMfa: true,
    selfAssignable: false,
    permissions: [...ADMIN_PERMISSIONS, 'settings.update', 'user.role.grant'],
  },
};

export function isRoleKey(value: string): value is RoleKey {
  return (ROLE_KEYS as readonly string[]).includes(value);
}

/** Union of the permissions of the given roles. Unknown role keys grant nothing. */
export function permissionsFor(roleKeys: readonly string[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const key of roleKeys) {
    if (isRoleKey(key)) for (const p of ROLES[key].permissions) out.add(p);
  }
  return out;
}

/** True if any of the roles requires TOTP. Unknown role keys fail closed (require MFA). */
export function requiresMfa(roleKeys: readonly string[]): boolean {
  return roleKeys.some((key) => !isRoleKey(key) || ROLES[key].requiresMfa);
}
