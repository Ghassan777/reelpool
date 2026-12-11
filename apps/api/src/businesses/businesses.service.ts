import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  Business,
  CreateBusinessRequest,
  InvitationPreview,
  InviteMemberRequest,
  TeamResponse,
  UpdateBusinessRequest,
} from '@reelpool/contracts';
import { type BusinessAction, type BusinessRole, canInBusiness, keepsAnOwner } from '@reelpool/core';
import type { Prisma } from '@reelpool/db';
import { AuditService } from '../audit/audit.service.js';
import type { AuthContext, RequestMeta } from '../auth/auth-context.js';
import { hashToken, randomToken } from '../auth/crypto.js';
import { AppError } from '../common/app-error.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';
import { EMAIL_SENDER, type EmailSender } from '../email/email.sender.js';
import { PrismaService } from '../prisma/prisma.service.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NOT_FOUND = 'Business not found.';
const INVALID_INVITE = 'This invitation is invalid, expired or already used.';

type BusinessRow = Prisma.BusinessGetPayload<object>;

function toBusiness(b: BusinessRow, myRole: BusinessRole): Business {
  return {
    id: b.id,
    legalName: b.legalName,
    displayName: b.displayName,
    countryCode: b.countryCode,
    website: b.website,
    verificationStatus: b.verificationStatus,
    myRole,
    createdAt: b.createdAt.toISOString(),
  };
}

/**
 * Business profiles and teams. Access is decided by the caller's membership role in that
 * business (packages/core/src/business-access.ts). Non-members get 404, not 403, so business
 * ids can't be probed.
 */
@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Loads the business and the caller's role, or throws. 404 for non-members; 403 if the role can't do `action`. */
  private async authorize(auth: AuthContext, businessId: string, action: BusinessAction) {
    const membership = await this.prisma.businessMember.findUnique({
      where: { businessId_userId: { businessId, userId: auth.user.id } },
      include: { business: true },
    });
    if (!membership) throw new AppError('NOT_FOUND', NOT_FOUND);
    if (!canInBusiness(membership.role, action)) throw new AppError('FORBIDDEN', "Your role in this business can't do that.");
    return membership;
  }

  private async assertActiveCountry(countryCode: string): Promise<void> {
    const country = await this.prisma.country.findUnique({ where: { code: countryCode } });
    if (!country?.isActive) {
      const message = 'This country is not open yet.';
      throw new AppError('VALIDATION_FAILED', message, { issues: [{ path: 'countryCode', code: 'not_available', message }] });
    }
  }

  async create(auth: AuthContext, input: CreateBusinessRequest, meta: RequestMeta): Promise<Business> {
    await this.assertActiveCountry(input.countryCode);
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          legalName: input.legalName,
          displayName: input.displayName,
          website: input.website ?? null,
          countryCode: input.countryCode,
          members: { create: { userId: auth.user.id, role: 'OWNER' } },
        },
      });
      await this.audit.record(
        { actorId: auth.user.id, action: 'business.create', entityType: 'Business', entityId: business.id, after: { ...input }, ip: meta.ip },
        tx,
      );
      return toBusiness(business, 'OWNER');
    });
  }

  async listMine(auth: AuthContext): Promise<Business[]> {
    const rows = await this.prisma.businessMember.findMany({
      where: { userId: auth.user.id },
      include: { business: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((m) => toBusiness(m.business, m.role));
  }

  async get(auth: AuthContext, businessId: string): Promise<Business> {
    const m = await this.authorize(auth, businessId, 'view');
    return toBusiness(m.business, m.role);
  }

  async update(auth: AuthContext, businessId: string, input: UpdateBusinessRequest, meta: RequestMeta): Promise<Business> {
    const m = await this.authorize(auth, businessId, 'profile.update');
    if (input.legalName !== undefined && input.legalName !== m.business.legalName && m.business.verificationStatus !== 'UNVERIFIED') {
      throw new AppError('CONFLICT', 'The legal name of a verified business can only be changed by support.');
    }
    return this.prisma.$transaction(async (tx) => {
      const before = { legalName: m.business.legalName, displayName: m.business.displayName, website: m.business.website };
      // Only fields actually sent are changed (undefined = leave as is, null website = clear it).
      const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Prisma.BusinessUpdateInput;
      const updated = await tx.business.update({ where: { id: businessId }, data });
      await this.audit.record(
        { actorId: auth.user.id, action: 'business.update', entityType: 'Business', entityId: businessId, before, after: { ...input }, ip: meta.ip },
        tx,
      );
      return toBusiness(updated, m.role);
    });
  }

  // ───────────── Team ─────────────

  async team(auth: AuthContext, businessId: string): Promise<TeamResponse> {
    const m = await this.authorize(auth, businessId, 'view');
    const members = await this.prisma.businessMember.findMany({
      where: { businessId },
      include: { user: { select: { email: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const invitations = canInBusiness(m.role, 'team.manage')
      ? await this.prisma.businessInvitation.findMany({
          where: { businessId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return {
      members: members.map((x) => ({ userId: x.userId, email: x.user.email, role: x.role, joinedAt: x.createdAt.toISOString() })),
      invitations: invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role === 'OWNER' ? 'MANAGER' : i.role, // unreachable: SQL CHECK forbids OWNER invitations
        expiresAt: i.expiresAt.toISOString(),
      })),
    };
  }

  async invite(auth: AuthContext, businessId: string, input: InviteMemberRequest, meta: RequestMeta): Promise<void> {
    const m = await this.authorize(auth, businessId, 'team.manage');
    const alreadyMember = await this.prisma.businessMember.findFirst({ where: { businessId, user: { email: input.email } } });
    if (alreadyMember) throw new AppError('CONFLICT', 'This person is already on the team.');

    const token = randomToken();
    await this.prisma.$transaction(async (tx) => {
      // One live invitation per email: a re-invite replaces the old link.
      await tx.businessInvitation.updateMany({
        where: { businessId, email: input.email, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const invitation = await tx.businessInvitation.create({
        data: {
          businessId,
          email: input.email,
          role: input.role,
          tokenHash: hashToken(this.config.sessionSecret, token),
          invitedById: auth.user.id,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        },
      });
      await this.audit.record(
        { actorId: auth.user.id, action: 'business.member.invite', entityType: 'Business', entityId: businessId, after: { invitationId: invitation.id, email: input.email, role: input.role }, ip: meta.ip },
        tx,
      );
    });

    const link = `${this.config.webAppUrl}/invite?token=${encodeURIComponent(token)}`;
    try {
      await this.email.send({
        to: input.email,
        subject: `${m.business.displayName} invited you to ${this.config.brandName}`,
        text: [
          `${auth.user.email} invited you to join ${m.business.displayName} on ${this.config.brandName} as ${input.role.toLowerCase()}.`,
          `Accept the invitation: ${link}`,
          `Sign up or log in with this email address (${input.email}) to accept. The link expires in 7 days.`,
        ].join('\n\n'),
      });
    } catch (e) {
      this.logger.error('Invitation email could not be sent', e instanceof Error ? e.stack : String(e));
    }
  }

  async revokeInvitation(auth: AuthContext, businessId: string, invitationId: string, meta: RequestMeta): Promise<void> {
    await this.authorize(auth, businessId, 'team.manage');
    const { count } = await this.prisma.businessInvitation.updateMany({
      where: { id: invitationId, businessId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new AppError('NOT_FOUND', 'Invitation not found.');
    await this.audit.record({ actorId: auth.user.id, action: 'business.member.invite_revoke', entityType: 'Business', entityId: businessId, after: { invitationId }, ip: meta.ip });
  }

  /**
   * Changes a member's role or removes them (toRole null). Owners manage everyone; any member may
   * remove themselves. Owner rows are locked so two concurrent changes can't remove the last owner.
   */
  async changeMember(auth: AuthContext, businessId: string, userId: string, toRole: BusinessRole | null, meta: RequestMeta): Promise<void> {
    const self = userId === auth.user.id;
    if (!(self && toRole === null)) await this.authorize(auth, businessId, 'team.manage');
    else await this.authorize(auth, businessId, 'view');

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "BusinessMember" WHERE "businessId" = ${businessId}::uuid AND role = 'OWNER' FOR UPDATE`;
      const target = await tx.businessMember.findUnique({ where: { businessId_userId: { businessId, userId } } });
      if (!target) throw new AppError('NOT_FOUND', 'Member not found.');
      if (target.role === toRole) return;
      const owners = await tx.businessMember.count({ where: { businessId, role: 'OWNER' } });
      if (!keepsAnOwner(owners, target.role, toRole)) {
        throw new AppError('CONFLICT', 'A business needs at least one owner. Make someone else an owner first.');
      }
      if (toRole === null) await tx.businessMember.delete({ where: { id: target.id } });
      else await tx.businessMember.update({ where: { id: target.id }, data: { role: toRole } });
      await this.audit.record(
        {
          actorId: auth.user.id,
          action: toRole === null ? 'business.member.remove' : 'business.member.role_change',
          entityType: 'Business',
          entityId: businessId,
          before: { userId, role: target.role },
          after: { userId, role: toRole },
          ip: meta.ip,
        },
        tx,
      );
    });
  }

  // ───────────── Invitations (invitee side) ─────────────

  private async findLiveInvitation(token: string) {
    const inv = await this.prisma.businessInvitation.findUnique({
      where: { tokenHash: hashToken(this.config.sessionSecret, token) },
      include: { business: true },
    });
    if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt <= new Date()) {
      throw new AppError('BAD_REQUEST', INVALID_INVITE);
    }
    return inv;
  }

  async previewInvitation(auth: AuthContext, token: string): Promise<InvitationPreview> {
    const inv = await this.findLiveInvitation(token);
    return {
      businessName: inv.business.displayName,
      role: inv.role === 'OWNER' ? 'MANAGER' : inv.role,
      email: inv.email,
      forYou: inv.email === auth.user.email,
    };
  }

  /**
   * Joins the business. The invitation must be for the signed-in (verified) email. Accepting also
   * grants the global `business` role, so the new member can use business features.
   */
  async acceptInvitation(auth: AuthContext, token: string, meta: RequestMeta): Promise<string> {
    const inv = await this.findLiveInvitation(token);
    if (inv.email !== auth.user.email) {
      throw new AppError('FORBIDDEN', 'This invitation was sent to a different email address.');
    }
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.businessInvitation.updateMany({
        where: { id: inv.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) throw new AppError('BAD_REQUEST', INVALID_INVITE);

      const existing = await tx.businessMember.findUnique({ where: { businessId_userId: { businessId: inv.businessId, userId: auth.user.id } } });
      if (!existing) await tx.businessMember.create({ data: { businessId: inv.businessId, userId: auth.user.id, role: inv.role } });

      if (!auth.roles.some((r) => r.key === 'business')) {
        const role = await tx.role.findUniqueOrThrow({ where: { key: 'business' } });
        await tx.userRole.create({ data: { userId: auth.user.id, roleId: role.id } });
      }
      await this.audit.record(
        { actorId: auth.user.id, action: 'business.member.join', entityType: 'Business', entityId: inv.businessId, after: { invitationId: inv.id, role: inv.role }, ip: meta.ip },
        tx,
      );
    });
    return inv.businessId;
  }
}
