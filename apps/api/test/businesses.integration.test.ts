import type { INestApplication } from '@nestjs/common';
import { BusinessListResponseSchema, BusinessSchema, ErrorResponseSchema, TeamResponseSchema } from '@reelpool/contracts';
import { createPrismaClient } from '@reelpool/db';
import { seedReferenceData } from '@reelpool/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppConfig, loadConfig } from '../src/config/env.js';
import { buildApp, client, dbTestsEnabled, PASSWORD, RecordingEmailSender, testDomain } from './e2e-helpers.js';
import { TEST_SECRETS } from './helpers.js';

const DOMAIN = testDomain();
const email = (name: string) => `${name}@${DOMAIN}`;
const code = (body: unknown) => ErrorResponseSchema.parse(body).error.code;

describe.runIf(dbTestsEnabled)('businesses and teams (real database)', () => {
  const databaseUrl = process.env['DATABASE_URL'] ?? '';
  const emails = new RecordingEmailSender();
  let config: AppConfig;
  let prisma: ReturnType<typeof createPrismaClient>;
  let app: INestApplication;

  /** Registers, verifies and logs in. Returns a cookie-keeping client. */
  async function user(name: string, accountType: 'creator' | 'business') {
    const c = client(app);
    await c.post('/auth/register', { email: email(name), password: PASSWORD, accountType, countryCode: 'LB' }).expect(202);
    await c.post('/auth/verify-email', { token: emails.tokenFor(email(name)) }).expect(200);
    await c.post('/auth/login', { email: email(name), password: PASSWORD }).expect(200);
    return c;
  }

  let owner: ReturnType<typeof client>;
  let ownerId = '';
  let businessId = '';

  beforeAll(async () => {
    config = { ...loadConfig({ ...process.env, ...TEST_SECRETS, NODE_ENV: 'test', BRAND_NAME: 'Reelpool' }), rateLimit: false };
    prisma = createPrismaClient(databaseUrl);
    await seedReferenceData(databaseUrl);
    app = await buildApp(config, emails);
    owner = await user('owner', 'business');
    ownerId = (await owner.get('/auth/me')).body.user.id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { endsWith: `@${DOMAIN}` } }, select: { id: true } });
    await prisma.business.deleteMany({ where: { members: { some: { userId: { in: users.map((u) => u.id) } } } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${DOMAIN}` } } });
    await prisma.$disconnect();
    await app?.close();
  });

  describe('profile', () => {
    it('only business accounts can create a business', async () => {
      const creator = await user('creator', 'creator');
      const res = await creator.post('/businesses', { legalName: 'Nope SAL', displayName: 'Nope', countryCode: 'LB' }).expect(403);
      expect(code(res.body)).toBe('FORBIDDEN');
    });

    it('creates a business with the caller as owner', async () => {
      const res = await owner
        .post('/businesses', { legalName: '  Cedar Coffee SAL ', displayName: 'Cedar Coffee', website: 'https://cedar.example', countryCode: 'lb' })
        .expect(201);
      const b = BusinessSchema.parse(res.body);
      expect(b).toMatchObject({ legalName: 'Cedar Coffee SAL', displayName: 'Cedar Coffee', countryCode: 'LB', myRole: 'OWNER', verificationStatus: 'UNVERIFIED' });
      businessId = b.id;
      const list = BusinessListResponseSchema.parse((await owner.get('/businesses').expect(200)).body);
      expect(list.businesses.map((x) => x.id)).toEqual([businessId]);
    });

    it('rejects closed countries and bad websites', async () => {
      const closed = await owner.post('/businesses', { legalName: 'UAE Co', displayName: 'UAE Co', countryCode: 'AE' }).expect(400);
      expect(ErrorResponseSchema.parse(closed.body).error.details).toMatchObject({ issues: [{ path: 'countryCode' }] });
      await owner.post('/businesses', { legalName: 'Bad Site', displayName: 'Bad', website: 'javascript:alert(1)', countryCode: 'LB' }).expect(400);
    });

    it('updates only the fields sent, and clears the website with null', async () => {
      const res = await owner.patch(`/businesses/${businessId}`, { displayName: 'Cedar Coffee Co' }).expect(200);
      expect(res.body).toMatchObject({ displayName: 'Cedar Coffee Co', legalName: 'Cedar Coffee SAL', website: 'https://cedar.example' });
      const cleared = await owner.patch(`/businesses/${businessId}`, { website: null }).expect(200);
      expect(cleared.body.website).toBeNull();
    });

    it('locks the legal name once verified', async () => {
      await prisma.business.update({ where: { id: businessId }, data: { verificationStatus: 'VERIFIED' } });
      const res = await owner.patch(`/businesses/${businessId}`, { legalName: 'Something Else SAL' }).expect(409);
      expect(code(res.body)).toBe('CONFLICT');
      await owner.patch(`/businesses/${businessId}`, { displayName: 'Still Editable' }).expect(200);
      await prisma.business.update({ where: { id: businessId }, data: { verificationStatus: 'UNVERIFIED' } });
    });

    it('hides businesses from non-members (404, not 403) and rejects malformed ids', async () => {
      const outsider = await user('outsider', 'business');
      expect(code((await outsider.get(`/businesses/${businessId}`).expect(404)).body)).toBe('NOT_FOUND');
      await outsider.patch(`/businesses/${businessId}`, { displayName: 'Hijack' }).expect(404);
      await outsider.get('/businesses/not-a-uuid').expect(404);
    });
  });

  describe('team', () => {
    it('invites by email; the invitee signs up, previews and accepts', async () => {
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('Manager').toUpperCase(), role: 'MANAGER' }).expect(204);
      const mail = emails.lastTo(email('manager'));
      expect(mail?.text).toContain('http://localhost:3000/invite?token=');
      const team = TeamResponseSchema.parse((await owner.get(`/businesses/${businessId}/team`).expect(200)).body);
      expect(team.invitations).toMatchObject([{ email: email('manager'), role: 'MANAGER' }]);

      const token = emails.tokenFor(email('manager'));
      const manager = await user('manager', 'creator');
      const preview = await manager.post('/invitations/preview', { token }).expect(200);
      expect(preview.body).toMatchObject({ businessName: 'Still Editable', role: 'MANAGER', forYou: true });

      const accepted = await manager.post('/invitations/accept', { token }).expect(200);
      expect(accepted.body).toEqual({ businessId });
      await manager.post('/invitations/accept', { token }).expect(400);

      const me = (await manager.get('/auth/me').expect(200)).body;
      expect(me.roles.map((r: { key: string }) => r.key).sort()).toEqual(['business', 'creator']);
      const list = BusinessListResponseSchema.parse((await manager.get('/businesses').expect(200)).body);
      expect(list.businesses).toMatchObject([{ id: businessId, myRole: 'MANAGER' }]);
    });

    it('refuses an invitation meant for someone else', async () => {
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('intended'), role: 'VIEWER' }).expect(204);
      const token = emails.tokenFor(email('intended'));
      const other = await user('other', 'business');
      expect((await other.post('/invitations/preview', { token }).expect(200)).body.forYou).toBe(false);
      expect(code((await other.post('/invitations/accept', { token }).expect(403)).body)).toBe('FORBIDDEN');
    });

    it('re-inviting replaces the old link, and revoking kills it', async () => {
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('again'), role: 'VIEWER' }).expect(204);
      const first = emails.tokenFor(email('again'));
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('again'), role: 'VIEWER' }).expect(204);
      const second = emails.tokenFor(email('again'));
      const again = await user('again', 'creator');
      await again.post('/invitations/preview', { token: first }).expect(400);
      await again.post('/invitations/preview', { token: second }).expect(200);

      const team = TeamResponseSchema.parse((await owner.get(`/businesses/${businessId}/team`)).body);
      const inv = team.invitations.find((i) => i.email === email('again'));
      await owner.delete(`/businesses/${businessId}/invitations/${inv?.id}`).expect(204);
      await again.post('/invitations/accept', { token: second }).expect(400);
    });

    it('rejects inviting an existing member or an owner role', async () => {
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('manager'), role: 'VIEWER' }).expect(409);
      await owner.post(`/businesses/${businessId}/invitations`, { email: email('x'), role: 'OWNER' }).expect(400);
    });

    it('enforces roles: managers edit but cannot manage the team; viewers only view', async () => {
      const manager = client(app);
      await manager.post('/auth/login', { email: email('manager'), password: PASSWORD }).expect(200);
      await manager.patch(`/businesses/${businessId}`, { displayName: 'By Manager' }).expect(200);
      expect(code((await manager.post(`/businesses/${businessId}/invitations`, { email: email('y'), role: 'VIEWER' }).expect(403)).body)).toBe('FORBIDDEN');
      const team = TeamResponseSchema.parse((await manager.get(`/businesses/${businessId}/team`).expect(200)).body);
      expect(team.invitations).toEqual([]);

      await owner.post(`/businesses/${businessId}/invitations`, { email: email('viewer'), role: 'VIEWER' }).expect(204);
      const token = emails.tokenFor(email('viewer'));
      const viewer = await user('viewer', 'creator');
      await viewer.post('/invitations/accept', { token }).expect(200);
      await viewer.get(`/businesses/${businessId}`).expect(200);
      await viewer.patch(`/businesses/${businessId}`, { displayName: 'By Viewer' }).expect(403);
    });

    it('never loses its last owner; ownership can be handed over', async () => {
      expect(code((await owner.delete(`/businesses/${businessId}/members/${ownerId}`).expect(409)).body)).toBe('CONFLICT');
      await owner.patch(`/businesses/${businessId}/members/${ownerId}`, { role: 'MANAGER' }).expect(409);

      const managerId = (await prisma.user.findUniqueOrThrow({ where: { email: email('manager') } })).id;
      await owner.patch(`/businesses/${businessId}/members/${managerId}`, { role: 'OWNER' }).expect(204);
      await owner.delete(`/businesses/${businessId}/members/${ownerId}`).expect(204); // the old owner leaves
      await owner.get(`/businesses/${businessId}`).expect(404);

      const team = TeamResponseSchema.parse(
        (await (async () => {
          const m = client(app);
          await m.post('/auth/login', { email: email('manager'), password: PASSWORD }).expect(200);
          return m.get(`/businesses/${businessId}/team`);
        })()).body,
      );
      expect(team.members.map((m) => [m.email, m.role])).toEqual(
        expect.arrayContaining([[email('manager'), 'OWNER'], [email('viewer'), 'VIEWER']]),
      );
      expect(team.members.some((m) => m.userId === ownerId)).toBe(false);
    });

    it('lets any member leave, and a viewer cannot remove others', async () => {
      const viewer = client(app);
      await viewer.post('/auth/login', { email: email('viewer'), password: PASSWORD }).expect(200);
      const managerId = (await prisma.user.findUniqueOrThrow({ where: { email: email('manager') } })).id;
      await viewer.delete(`/businesses/${businessId}/members/${managerId}`).expect(403);
      const viewerId = (await viewer.get('/auth/me')).body.user.id;
      await viewer.delete(`/businesses/${businessId}/members/${viewerId}`).expect(204);
      await viewer.get(`/businesses/${businessId}`).expect(404);
    });

    it('records team changes in the audit log', async () => {
      const actions = (await prisma.auditLog.findMany({ where: { entityId: businessId } })).map((r) => r.action);
      expect(new Set(actions)).toEqual(
        new Set(['business.create', 'business.update', 'business.member.invite', 'business.member.invite_revoke', 'business.member.join', 'business.member.role_change', 'business.member.remove']),
      );
    });
  });
});
