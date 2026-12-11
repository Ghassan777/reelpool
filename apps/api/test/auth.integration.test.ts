import { Controller, Get, type INestApplication, Module } from '@nestjs/common';
import { ErrorResponseSchema, MeResponseSchema } from '@reelpool/contracts';
import { createPrismaClient } from '@reelpool/db';
import { seedReferenceData } from '@reelpool/db/seed';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequirePermissions } from '../src/auth/decorators.js';
import { totpCodeAt } from '../src/auth/totp.js';
import { type AppConfig, loadConfig } from '../src/config/env.js';
import { buildApp as buildE2eApp, dbTestsEnabled, ORIGIN, PASSWORD, RecordingEmailSender, testDomain } from './e2e-helpers.js';
import { TEST_SECRETS } from './helpers.js';

const enabled = dbTestsEnabled;

@Controller('probe')
class ProbeController {
  @Get('signed-in')
  signedIn() {
    return { ok: true };
  }

  @Get('creator')
  @RequirePermissions('campaign.join')
  creator() {
    return { ok: true };
  }

  @Get('admin')
  @RequirePermissions('campaign.approve')
  admin() {
    return { ok: true };
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

const DOMAIN = testDomain();
const email = (name: string) => `${name}@${DOMAIN}`;

const buildApp = (config: AppConfig, emails: RecordingEmailSender) => buildE2eApp(config, emails, [ProbeModule]);

function errorCode(body: unknown): string {
  return ErrorResponseSchema.parse(body).error.code;
}

describe.runIf(enabled)('auth (real database)', () => {
  const databaseUrl = process.env['DATABASE_URL'] ?? '';
  const emails = new RecordingEmailSender();
  // Created in beforeAll, not here: this body also runs when the suite is skipped (no database).
  let config: AppConfig;
  let prisma: ReturnType<typeof createPrismaClient>;
  let app: INestApplication;

  const agent = () => request.agent(app.getHttpServer());
  const post = (a: ReturnType<typeof agent>, path: string, body?: object) =>
    a.post(`/v1/auth/${path}`).set('origin', ORIGIN).send(body ?? {});

  async function registerAndVerify(name: string, accountType: 'creator' | 'business' = 'creator') {
    const a = agent();
    await post(a, 'register', { email: email(name), password: PASSWORD, accountType, countryCode: 'LB' }).expect(202);
    await post(a, 'verify-email', { token: emails.tokenFor(email(name)) }).expect(200);
    return a;
  }

  async function login(name: string) {
    const a = agent();
    const res = await post(a, 'login', { email: email(name), password: PASSWORD }).expect(200);
    return { a, me: MeResponseSchema.parse(res.body), res };
  }

  async function grant(name: string, roleKey: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: email(name) } });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }

  beforeAll(async () => {
    config = { ...loadConfig({ ...process.env, ...TEST_SECRETS, NODE_ENV: 'test', BRAND_NAME: 'Reelpool' }), rateLimit: false };
    prisma = createPrismaClient(databaseUrl);
    await seedReferenceData(databaseUrl);
    app = await buildApp(config, emails);
  });

  afterAll(async () => {
    // Users cascade to sessions, tokens and roles. Audit rows stay: the audit log is append-only.
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${DOMAIN}` } } });
    await prisma.$disconnect();
    await app?.close();
  });

  describe('registration and email verification', () => {
    it('registers, emails a link, and the link verifies once', async () => {
      const a = agent();
      const res = await post(a, 'register', { email: `  Maya@${DOMAIN.toUpperCase()} `, password: PASSWORD, accountType: 'creator', countryCode: 'lb' }).expect(202);
      expect(res.body).toEqual({ status: 'verification_sent' });
      expect(res.headers['set-cookie']).toBeUndefined();

      const user = await prisma.user.findUniqueOrThrow({ where: { email: email('maya') }, include: { roles: { include: { role: true } } } });
      expect(user.status).toBe('PENDING_VERIFICATION');
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.roles.map((r) => r.role.key)).toEqual(['creator']);

      const token = emails.tokenFor(email('maya'));
      expect(emails.lastTo(email('maya'))?.text).toContain('http://localhost:3000/verify-email?token=');
      await post(a, 'verify-email', { token }).expect(200, { status: 'verified' });
      const again = await post(a, 'verify-email', { token }).expect(400);
      expect(errorCode(again.body)).toBe('BAD_REQUEST');

      const verified = await prisma.user.findUniqueOrThrow({ where: { email: email('maya') } });
      expect(verified.status).toBe('ACTIVE');
      expect(verified.emailVerifiedAt).not.toBeNull();
    });

    it('answers the same for a taken email, without revealing it', async () => {
      const a = agent();
      const res = await post(a, 'register', { email: email('maya'), password: 'another long password', accountType: 'business', countryCode: 'LB' }).expect(202);
      expect(res.body).toEqual({ status: 'verification_sent' });
      expect(emails.lastTo(email('maya'))?.subject).toMatch(/already have/);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: email('maya') }, include: { roles: true } });
      expect(user.roles).toHaveLength(1); // nothing changed
    });

    it('re-sends a fresh link to a pending user and kills the old one', async () => {
      const a = agent();
      const body = { email: email('pending'), password: PASSWORD, accountType: 'creator', countryCode: 'LB' };
      await post(a, 'register', body).expect(202);
      const first = emails.tokenFor(email('pending'));
      await post(a, 'register', body).expect(202);
      const second = emails.tokenFor(email('pending'));
      expect(second).not.toBe(first);
      await post(a, 'verify-email', { token: first }).expect(400);
      await post(a, 'verify-email', { token: second }).expect(200);
    });

    it('rejects countries that are not open, weak passwords and staff roles', async () => {
      const a = agent();
      const closed = await post(a, 'register', { email: email('uae'), password: PASSWORD, accountType: 'creator', countryCode: 'AE' }).expect(400);
      expect(ErrorResponseSchema.parse(closed.body).error.details).toMatchObject({ issues: [{ path: 'countryCode' }] });
      const weak = await post(a, 'register', { email: email('weak'), password: 'short', accountType: 'creator', countryCode: 'LB' }).expect(400);
      expect(errorCode(weak.body)).toBe('VALIDATION_FAILED');
      await post(a, 'register', { email: email('sneaky'), password: PASSWORD, accountType: 'admin', countryCode: 'LB' }).expect(400);
      expect(await prisma.user.count({ where: { email: { in: [email('uae'), email('weak'), email('sneaky')] } } })).toBe(0);
    });
  });

  describe('countries', () => {
    it('lists only countries open for sign-up, without a session', async () => {
      const res = await agent().get('/v1/countries').expect(200);
      expect(res.body.countries).toEqual(expect.arrayContaining([{ code: 'LB', name: 'Lebanon' }]));
      expect(res.body.countries.map((c: { code: string }) => c.code)).not.toContain('AE');
    });
  });

  describe('login, sessions and access', () => {
    it('rejects wrong passwords and unknown emails with the same answer', async () => {
      const a = agent();
      const wrong = await post(a, 'login', { email: email('maya'), password: 'wrong password!!' }).expect(401);
      const unknown = await post(a, 'login', { email: email('nobody'), password: 'wrong password!!' }).expect(401);
      expect(ErrorResponseSchema.parse(wrong.body).error.message).toBe(ErrorResponseSchema.parse(unknown.body).error.message);
    });

    it('sets an httpOnly, SameSite=Lax session cookie and resolves /me', async () => {
      const { a, me, res } = await login('maya');
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/^sid=[A-Za-z0-9_-]{43};/);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).toMatch(/Path=\//);
      expect(me.user).toMatchObject({ email: email('maya'), emailVerified: true, status: 'ACTIVE', mfaEnabled: false });
      expect(me.permissions).toEqual(['campaign.join', 'submission.create']);
      expect(me.session).toEqual({ mfaRequired: false, mfaPassed: false });

      await a.get('/v1/auth/me').expect(200);
      await a.get('/v1/probe/creator').expect(200);
      const forbidden = await a.get('/v1/probe/admin').expect(403);
      expect(errorCode(forbidden.body)).toBe('FORBIDDEN');
    });

    it('requires a session by default', async () => {
      const res = await agent().get('/v1/probe/signed-in').expect(401);
      expect(errorCode(res.body)).toBe('UNAUTHENTICATED');
      await agent().get('/v1/probe/signed-in').set('cookie', 'sid=forged-token-value').expect(401);
    });

    it('lets unverified users sign in but not use the product', async () => {
      const a = agent();
      await post(a, 'register', { email: email('unverified'), password: PASSWORD, accountType: 'creator', countryCode: 'LB' }).expect(202);
      const { a: s, me } = await login('unverified');
      expect(me.user.emailVerified).toBe(false);
      const blocked = await s.get('/v1/probe/signed-in').expect(403);
      expect(errorCode(blocked.body)).toBe('EMAIL_NOT_VERIFIED');
      await post(s, 'resend-verification').expect(204);
      await post(s, 'verify-email', { token: emails.tokenFor(email('unverified')) }).expect(200);
      await s.get('/v1/probe/creator').expect(200);
    });

    it('rotates the session on login and revokes it on logout', async () => {
      const { a } = await login('maya');
      const oldCookie = (await a.get('/v1/auth/me')).request.cookies;
      await post(a, 'login', { email: email('maya'), password: PASSWORD }).expect(200);
      await agent().get('/v1/auth/me').set('cookie', oldCookie).expect(401);

      await post(a, 'logout').expect(204);
      await a.get('/v1/auth/me').expect(401);
    });

    it('logout-all signs out every device', async () => {
      const one = await login('maya');
      const two = await login('maya');
      await post(one.a, 'logout-all').expect(204);
      await two.a.get('/v1/auth/me').expect(401);
      await one.a.get('/v1/auth/me').expect(401);
    });

    it('cuts off suspended users immediately', async () => {
      await registerAndVerify('suspended');
      const { a } = await login('suspended');
      await prisma.user.update({ where: { email: email('suspended') }, data: { status: 'SUSPENDED' } });
      await a.get('/v1/auth/me').expect(401);
      const res = await post(agent(), 'login', { email: email('suspended'), password: PASSWORD }).expect(403);
      expect(errorCode(res.body)).toBe('FORBIDDEN');
    });

    it('expires idle sessions', async () => {
      const { a } = await login('maya');
      const user = await prisma.user.findUniqueOrThrow({ where: { email: email('maya') } });
      await prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { lastSeenAt: new Date(Date.now() - config.sessionIdleMs - 1000) },
      });
      await a.get('/v1/auth/me').expect(401);
    });

    it('blocks state-changing requests from other origins', async () => {
      const res = await agent()
        .post('/v1/auth/login')
        .set('origin', 'https://evil.example')
        .send({ email: email('maya'), password: PASSWORD })
        .expect(403);
      expect(errorCode(res.body)).toBe('FORBIDDEN');
      await agent().post('/v1/auth/login').set('sec-fetch-site', 'cross-site').send({ email: email('maya'), password: PASSWORD }).expect(403);
    });
  });

  describe('admin TOTP', () => {
    let secret = '';

    it('forces enrolment before any admin route, then grants access', async () => {
      await registerAndVerify('admin');
      await grant('admin', 'admin');
      const { a, me } = await login('admin');
      expect(me.session).toEqual({ mfaRequired: true, mfaPassed: false });
      expect(me.user.mfaEnabled).toBe(false);

      const blocked = await a.get('/v1/probe/admin').expect(403);
      expect(errorCode(blocked.body)).toBe('MFA_REQUIRED');
      expect(ErrorResponseSchema.parse(blocked.body).error.details).toEqual({ mfaEnabled: false });

      const setup = await post(a, 'mfa/setup').expect(200);
      secret = setup.body.secret;
      expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      const stored = await prisma.user.findUniqueOrThrow({ where: { email: email('admin') } });
      expect(stored.mfaSecretEnc).toMatch(/^v1\./);
      expect(stored.mfaSecretEnc).not.toContain(secret);

      const wrong = await post(a, 'mfa/enable', { code: '000000' === totpCodeAt(secret, Date.now()) ? '111111' : '000000' }).expect(400);
      expect(errorCode(wrong.body)).toBe('VALIDATION_FAILED');

      await post(a, 'mfa/enable', { code: totpCodeAt(secret, Date.now()) }).expect(204);
      await a.get('/v1/probe/admin').expect(200);
      const after = MeResponseSchema.parse((await a.get('/v1/auth/me').expect(200)).body);
      expect(after.session).toEqual({ mfaRequired: true, mfaPassed: true });
      expect(after.user.mfaEnabled).toBe(true);
      await post(a, 'mfa/setup').expect(409);
    });

    it('requires a fresh code every session and never accepts a code twice', async () => {
      const { a } = await login('admin');
      const blocked = await a.get('/v1/probe/admin').expect(403);
      expect(errorCode(blocked.body)).toBe('MFA_REQUIRED');

      // The code used at enrolment (same 30s step) is already spent.
      const replay = await post(a, 'mfa/verify', { code: totpCodeAt(secret, Date.now()) }).expect(400);
      expect(ErrorResponseSchema.parse(replay.body).error.details).toMatchObject({ issues: [{ path: 'code', code: 'code_used' }] });

      // The next step's code is accepted (clock-drift window), once.
      const next = totpCodeAt(secret, Date.now() + 30_000);
      await post(a, 'mfa/verify', { code: next }).expect(204);
      await a.get('/v1/probe/admin').expect(200);
    });

    it('revokes the session after five wrong codes', async () => {
      const { a } = await login('admin');
      const good = new Set([-30_000, 0, 30_000, 60_000].map((d) => totpCodeAt(secret, Date.now() + d)));
      const bad = ['000000', '111111', '222222', '333333', '444444', '555555', '666666'].filter((c) => !good.has(c));
      for (let i = 0; i < 4; i++) await post(a, 'mfa/verify', { code: bad[i] }).expect(400);
      const fifth = await post(a, 'mfa/verify', { code: bad[4] }).expect(401);
      expect(errorCode(fifth.body)).toBe('UNAUTHENTICATED');
      await a.get('/v1/auth/me').expect(401);
    });

    it('records security events in the audit log', async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: email('admin') } });
      const actions = (await prisma.auditLog.findMany({ where: { entityId: user.id }, orderBy: { createdAt: 'asc' } })).map((r) => r.action);
      expect(actions).toEqual(expect.arrayContaining(['user.register', 'user.email.verify', 'auth.login', 'auth.mfa.enable', 'auth.mfa.verify']));
    });
  });

  describe('email verification switched off (development)', () => {
    it('verifies new accounts at sign-up and pending ones at login, without email', async () => {
      const skipEmails = new RecordingEmailSender();
      const skipApp = await buildApp({ ...config, skipEmailVerification: true }, skipEmails);
      try {
        const a = request.agent(skipApp.getHttpServer());
        const res = await a.post('/v1/auth/register').set('origin', ORIGIN)
          .send({ email: email('skipped'), password: PASSWORD, accountType: 'creator', countryCode: 'LB' }).expect(202);
        expect(res.body).toEqual({ status: 'verification_skipped' });
        expect(skipEmails.sent).toHaveLength(0);
        expect((await prisma.user.findUniqueOrThrow({ where: { email: email('skipped') } })).status).toBe('ACTIVE');

        // An account created while verification was on gets verified when it next logs in.
        await post(agent(), 'register', { email: email('stuck'), password: PASSWORD, accountType: 'creator', countryCode: 'LB' }).expect(202);
        const login = await a.post('/v1/auth/login').set('origin', ORIGIN).send({ email: email('stuck'), password: PASSWORD }).expect(200);
        expect(MeResponseSchema.parse(login.body).user).toMatchObject({ status: 'ACTIVE', emailVerified: true });
      } finally {
        await skipApp.close();
      }
    });
  });

  describe('rate limiting', () => {
    it('limits sign-up attempts per IP', async () => {
      const limited = await buildApp({ ...config, rateLimit: true }, new RecordingEmailSender());
      try {
        const a = request.agent(limited.getHttpServer());
        for (let i = 0; i < 5; i++) await a.post('/v1/auth/register').set('origin', ORIGIN).send({}).expect(400);
        const res = await a.post('/v1/auth/register').set('origin', ORIGIN).send({}).expect(429);
        expect(errorCode(res.body)).toBe('RATE_LIMITED');
      } finally {
        await limited.close();
      }
    });
  });
});
