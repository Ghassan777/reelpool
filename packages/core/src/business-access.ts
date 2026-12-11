/**
 * What each member role can do inside one business. Global permissions (access.ts) say what a
 * user may do on the platform; these say what they may do in a business they belong to.
 */
export const BUSINESS_ROLES = ['OWNER', 'MANAGER', 'VIEWER'] as const;
export type BusinessRole = (typeof BUSINESS_ROLES)[number];

/** Roles that can be given through an invitation. Ownership is never handed out by invite. */
export const INVITABLE_BUSINESS_ROLES = ['MANAGER', 'VIEWER'] as const satisfies readonly BusinessRole[];
export type InvitableBusinessRole = (typeof INVITABLE_BUSINESS_ROLES)[number];

export const BUSINESS_ACTIONS = ['view', 'profile.update', 'team.manage', 'campaign.manage'] as const;
export type BusinessAction = (typeof BUSINESS_ACTIONS)[number];

const MATRIX: Readonly<Record<BusinessRole, readonly BusinessAction[]>> = {
  OWNER: ['view', 'profile.update', 'team.manage', 'campaign.manage'],
  MANAGER: ['view', 'profile.update', 'campaign.manage'],
  VIEWER: ['view'],
};

export function canInBusiness(role: BusinessRole | null | undefined, action: BusinessAction): boolean {
  return role ? MATRIX[role].includes(action) : false;
}

/**
 * Whether a team change leaves the business with at least one owner.
 * `owners` is the current owner count; `fromRole`/`toRole` describe the change (toRole null = removal).
 */
export function keepsAnOwner(owners: number, fromRole: BusinessRole, toRole: BusinessRole | null): boolean {
  if (fromRole !== 'OWNER' || toRole === 'OWNER') return true;
  return owners > 1;
}
