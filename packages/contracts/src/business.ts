import { z } from 'zod';
import { EmailSchema } from './auth.js';

export const BusinessRoleSchema = z.enum(['OWNER', 'MANAGER', 'VIEWER']);
export const InvitableRoleSchema = z.enum(['MANAGER', 'VIEWER']);

const WebsiteSchema = z
  .string()
  .trim()
  .max(200)
  .pipe(z.url({ protocol: /^https?$/ }));

export const CreateBusinessRequestSchema = z.object({
  legalName: z.string().trim().min(2).max(200),
  displayName: z.string().trim().min(2).max(80),
  website: WebsiteSchema.optional(),
  countryCode: z.string().trim().toUpperCase().length(2),
});
export type CreateBusinessRequest = z.infer<typeof CreateBusinessRequestSchema>;

/** Legal name can only change while the business is unverified (the API enforces it). Null clears the website. */
export const UpdateBusinessRequestSchema = z
  .object({
    legalName: z.string().trim().min(2).max(200),
    displayName: z.string().trim().min(2).max(80),
    website: WebsiteSchema.nullable(),
  })
  .partial();
export type UpdateBusinessRequest = z.infer<typeof UpdateBusinessRequestSchema>;

export const BusinessSchema = z.object({
  id: z.string(),
  legalName: z.string(),
  displayName: z.string(),
  countryCode: z.string(),
  website: z.string().nullable(),
  verificationStatus: z.enum(['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED']),
  myRole: BusinessRoleSchema,
  createdAt: z.string(),
});
export type Business = z.infer<typeof BusinessSchema>;

export const BusinessListResponseSchema = z.object({ businesses: z.array(BusinessSchema) });
export type BusinessListResponse = z.infer<typeof BusinessListResponseSchema>;

export const TeamResponseSchema = z.object({
  members: z.array(z.object({ userId: z.string(), email: z.string(), role: BusinessRoleSchema, joinedAt: z.string() })),
  /** Pending invitations; only owners see them (empty for other roles). */
  invitations: z.array(z.object({ id: z.string(), email: z.string(), role: InvitableRoleSchema, expiresAt: z.string() })),
});
export type TeamResponse = z.infer<typeof TeamResponseSchema>;

export const InviteMemberRequestSchema = z.object({ email: EmailSchema, role: InvitableRoleSchema });
export type InviteMemberRequest = z.infer<typeof InviteMemberRequestSchema>;

export const ChangeMemberRoleRequestSchema = z.object({ role: BusinessRoleSchema });
export type ChangeMemberRoleRequest = z.infer<typeof ChangeMemberRoleRequestSchema>;

export const InvitationTokenRequestSchema = z.object({ token: z.string().min(20).max(200) });
export type InvitationTokenRequest = z.infer<typeof InvitationTokenRequestSchema>;

export const InvitationPreviewSchema = z.object({
  businessName: z.string(),
  role: InvitableRoleSchema,
  email: z.string(),
  /** The invitation was sent to the signed-in user's email (only then can it be accepted). */
  forYou: z.boolean(),
});
export type InvitationPreview = z.infer<typeof InvitationPreviewSchema>;

export const AcceptInvitationResponseSchema = z.object({ businessId: z.string() });
export type AcceptInvitationResponse = z.infer<typeof AcceptInvitationResponseSchema>;
