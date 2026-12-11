import { Inject, Injectable, Logger } from '@nestjs/common';
import type { LoginRequest, MeResponse, MfaSetupResponse, RegisterRequest } from '@reelpool/contracts';
import { requiresMfa } from '@reelpool/core';
import { Prisma } from '@reelpool/db';
import { AppError } from '../common/app-error.js';
import { AuditService } from '../audit/audit.service.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';
import { EMAIL_SENDER, type EmailSender } from '../email/email.sender.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext, RequestMeta } from './auth-context.js';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  hashToken,
  randomToken,
  verifyAgainstDummy,
  verifyPassword,
} from './crypto.js';
import { SessionService } from './session.service.js';
import { matchTotp, newTotpSecret, totpUri } from './totp.js';

const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
/** Wrong TOTP codes allowed per session before it is revoked (stops brute force with a stolen password). */
export const MAX_MFA_FAILURES = 5;

const INVALID_CREDENTIALS = 'Email or password is incorrect.';
const INVALID_LINK = 'This link is invalid or has expired.';

/** Issue codes the web app translates: invalid_code (wrong) and code_used (replayed). */
function invalidCode(issue: 'invalid_code' | 'code_used' = 'invalid_code'): AppError {
  const message = issue === 'code_used' ? 'That code was already used. Wait for the next one.' : 'That code is incorrect.';
  return new AppError('VALIDATION_FAILED', message, { issues: [{ path: 'code', code: issue, message }] });
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ───────────── Registration and email verification ─────────────

  /**
   * Same outcome whether or not the email exists, so sign-up can't be used to discover accounts.
   * An existing pending user gets a fresh link; an existing active user gets a heads-up email.
   */
  async register(input: RegisterRequest, meta: RequestMeta): Promise<'verification_sent' | 'verification_skipped'> {
    const outcome = this.config.skipEmailVerification ? 'verification_skipped' : 'verification_sent';
    // Hash first so both branches cost the same time.
    const passwordHash = await hashPassword(input.password);

    const country = await this.prisma.country.findUnique({ where: { code: input.countryCode } });
    if (!country?.isActive) {
      const message = 'Sign-up is not open in this country yet.';
      throw new AppError('VALIDATION_FAILED', message, {
        issues: [{ path: 'countryCode', code: 'not_available', message }],
      });
    }

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      if (this.config.skipEmailVerification) await this.activateWithoutEmail(existing.id, meta);
      else await this.handleExistingSignup(existing);
      return outcome;
    }

    let token: string | null;
    try {
      token = await this.prisma.$transaction(async (tx) => {
        const role = await tx.role.findUniqueOrThrow({ where: { key: input.accountType } });
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            countryCode: input.countryCode,
            locale: input.locale,
            roles: { create: { roleId: role.id } },
            ...(this.config.skipEmailVerification ? { status: 'ACTIVE' as const, emailVerifiedAt: new Date() } : {}),
          },
        });
        await this.audit.record(
          {
            actorId: user.id,
            action: 'user.register',
            entityType: 'User',
            entityId: user.id,
            after: { accountType: input.accountType, countryCode: input.countryCode, ...(this.config.skipEmailVerification ? { emailVerification: 'skipped' } : {}) },
            ip: meta.ip,
          },
          tx,
        );
        return this.config.skipEmailVerification ? null : this.issueEmailToken(user.id, tx);
      });
    } catch (e) {
      // Lost a race with a concurrent sign-up for the same email: answer exactly as if it existed.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return outcome;
      throw e;
    }
    if (token) await this.sendVerificationEmail(input.email, token);
    return outcome;
  }

  /** Development only (config refuses it in production): verify a pending account with no email. */
  private async activateWithoutEmail(userId: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.user.updateMany({
        where: { id: userId, status: 'PENDING_VERIFICATION' },
        data: { status: 'ACTIVE', emailVerifiedAt: now },
      });
      if (count === 1) {
        await this.audit.record({ actorId: userId, action: 'user.email.verify', entityType: 'User', entityId: userId, after: { emailVerification: 'skipped' }, ip: meta.ip }, tx);
      }
    });
  }

  private async handleExistingSignup(user: { id: string; email: string; status: string }): Promise<void> {
    if (user.status === 'PENDING_VERIFICATION') {
      const token = await this.prisma.$transaction((tx) => this.issueEmailToken(user.id, tx));
      await this.sendVerificationEmail(user.email, token);
      return;
    }
    await this.sendEmail({
      to: user.email,
      subject: `You already have a ${this.config.brandName} account`,
      text: [
        `Someone tried to create a ${this.config.brandName} account with this email address.`,
        `If that was you, sign in instead: ${this.config.webAppUrl}/login`,
        `If it wasn't, you can ignore this email. Your account has not changed.`,
      ].join('\n\n'),
    });
  }

  /** Invalidates any outstanding verification link and issues a new one. Returns the raw token. */
  private async issueEmailToken(userId: string, tx: Prisma.TransactionClient): Promise<string> {
    const now = new Date();
    await tx.userToken.updateMany({
      where: { userId, purpose: 'EMAIL_VERIFICATION', usedAt: null },
      data: { usedAt: now },
    });
    const token = randomToken();
    await tx.userToken.create({
      data: {
        userId,
        purpose: 'EMAIL_VERIFICATION',
        tokenHash: hashToken(this.config.sessionSecret, token),
        expiresAt: new Date(now.getTime() + EMAIL_TOKEN_TTL_MS),
      },
    });
    return token;
  }

  private async sendVerificationEmail(to: string, token: string): Promise<void> {
    const link = `${this.config.webAppUrl}/verify-email?token=${encodeURIComponent(token)}`;
    await this.sendEmail({
      to,
      subject: `Verify your email for ${this.config.brandName}`,
      text: [
        `Confirm your email address to finish setting up your ${this.config.brandName} account:`,
        link,
        'This link expires in 24 hours. If you did not sign up, ignore this email.',
      ].join('\n\n'),
    });
  }

  /** Email failures must not fail the request (the user can ask for a new link); they are logged. */
  private async sendEmail(message: { to: string; subject: string; text: string }): Promise<void> {
    try {
      await this.email.send(message);
    } catch (e) {
      this.logger.error(`Email "${message.subject}" could not be sent`, e instanceof Error ? e.stack : String(e));
    }
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    const row = await this.prisma.userToken.findUnique({
      where: { tokenHash: hashToken(this.config.sessionSecret, token) },
    });
    if (!row || row.purpose !== 'EMAIL_VERIFICATION' || row.usedAt || row.expiresAt <= new Date()) {
      throw new AppError('BAD_REQUEST', INVALID_LINK);
    }

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // Conditional update makes the token single-use even under concurrent requests.
      const claimed = await tx.userToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
      if (claimed.count !== 1) throw new AppError('BAD_REQUEST', INVALID_LINK);

      await tx.user.updateMany({ where: { id: row.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
      // Only a pending user becomes active; a suspended user stays suspended.
      await tx.user.updateMany({ where: { id: row.userId, status: 'PENDING_VERIFICATION' }, data: { status: 'ACTIVE' } });
      await this.audit.record({ actorId: row.userId, action: 'user.email.verify', entityType: 'User', entityId: row.userId, ip: meta.ip }, tx);
    });
  }

  async resendVerification(auth: AuthContext): Promise<void> {
    if (auth.user.status !== 'PENDING_VERIFICATION') return;
    const token = await this.prisma.$transaction((tx) => this.issueEmailToken(auth.user.id, tx));
    await this.sendVerificationEmail(auth.user.email, token);
  }

  // ───────────── Login and sessions ─────────────

  /** Returns a new session token. Any session already on this browser is revoked (no fixation). */
  async login(input: LoginRequest, meta: RequestMeta, currentToken: string | undefined): Promise<{ token: string; expiresAt: Date }> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: { roles: { include: { role: true } } },
    });
    const ok = user ? await verifyPassword(user.passwordHash, input.password) : await verifyAgainstDummy(input.password);
    if (!user || !ok) {
      this.logger.warn(`Failed login [ip=${meta.ip ?? '?'}]`);
      throw new AppError('UNAUTHENTICATED', INVALID_CREDENTIALS);
    }
    if (user.status === 'SUSPENDED' || user.status === 'DELETED') {
      throw new AppError('FORBIDDEN', 'This account is not active. Please contact support.');
    }
    if (user.status === 'PENDING_VERIFICATION' && this.config.skipEmailVerification) {
      await this.activateWithoutEmail(user.id, meta);
    }

    if (currentToken) await this.sessions.revokeByToken(currentToken);
    const staff = requiresMfa(user.roles.map((r) => r.role.key));
    return this.prisma.$transaction(async (tx) => {
      const session = await this.sessions.create(user.id, staff, meta, tx);
      await this.audit.record({ actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ip: meta.ip }, tx);
      return session;
    });
  }

  async logout(auth: AuthContext): Promise<void> {
    await this.sessions.revoke(auth.sessionId);
  }

  async logoutEverywhere(auth: AuthContext, meta: RequestMeta): Promise<void> {
    const count = await this.sessions.revokeAllForUser(auth.user.id);
    await this.audit.record({ actorId: auth.user.id, action: 'auth.logout_all', entityType: 'User', entityId: auth.user.id, after: { sessionsRevoked: count }, ip: meta.ip });
  }

  me(auth: AuthContext): MeResponse {
    return {
      user: {
        id: auth.user.id,
        email: auth.user.email,
        emailVerified: auth.user.emailVerifiedAt !== null,
        status: auth.user.status,
        countryCode: auth.user.countryCode,
        locale: auth.user.locale,
        mfaEnabled: auth.user.mfaEnabled,
      },
      roles: auth.roles,
      permissions: [...auth.permissions].sort(),
      session: { mfaRequired: auth.mfaRequired, mfaPassed: auth.mfaPassed },
    };
  }

  // ───────────── TOTP ─────────────

  /** Issues (or re-issues) a pending secret. Turning MFA on needs a valid code via enableMfa. */
  async setupMfa(auth: AuthContext): Promise<MfaSetupResponse> {
    if (auth.user.mfaEnabled) throw new AppError('CONFLICT', 'Two-factor authentication is already on.');
    const secret = newTotpSecret();
    await this.prisma.user.update({
      where: { id: auth.user.id },
      data: { mfaSecretEnc: encryptSecret(this.config.tokenEncryptionKey, secret), mfaEnabledAt: null, mfaLastUsedStep: null },
    });
    return { otpauthUri: totpUri(secret, this.config.brandName, auth.user.email), secret };
  }

  async enableMfa(auth: AuthContext, code: string, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (user.mfaEnabledAt) throw new AppError('CONFLICT', 'Two-factor authentication is already on.');
    if (!user.mfaSecretEnc) throw new AppError('BAD_REQUEST', 'Start two-factor setup first.');

    const step = matchTotp(decryptSecret(this.config.tokenEncryptionKey, user.mfaSecretEnc), code);
    if (step === null) return this.failMfa(auth);

    await this.prisma.$transaction(async (tx) => {
      const enabled = await tx.user.updateMany({
        where: { id: user.id, mfaEnabledAt: null },
        data: { mfaEnabledAt: new Date(), mfaLastUsedStep: step },
      });
      if (enabled.count !== 1) throw new AppError('CONFLICT', 'Two-factor authentication is already on.');
      await tx.session.update({ where: { id: auth.sessionId }, data: { mfaPassed: true, mfaFailedAttempts: 0 } });
      await this.audit.record({ actorId: user.id, action: 'auth.mfa.enable', entityType: 'User', entityId: user.id, ip: meta.ip }, tx);
    });
  }

  async verifyMfa(auth: AuthContext, code: string, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });
    if (!user.mfaEnabledAt || !user.mfaSecretEnc) {
      throw new AppError('BAD_REQUEST', 'Set up two-factor authentication first.');
    }

    const step = matchTotp(decryptSecret(this.config.tokenEncryptionKey, user.mfaSecretEnc), code);
    if (step === null) return this.failMfa(auth);

    await this.prisma.$transaction(async (tx) => {
      // Accept each time step once: a code seen over someone's shoulder can't be reused.
      const accepted = await tx.user.updateMany({
        where: { id: user.id, OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }] },
        data: { mfaLastUsedStep: step },
      });
      if (accepted.count !== 1) throw invalidCode('code_used');
      await tx.session.update({ where: { id: auth.sessionId }, data: { mfaPassed: true, mfaFailedAttempts: 0 } });
      await this.audit.record({ actorId: user.id, action: 'auth.mfa.verify', entityType: 'User', entityId: user.id, ip: meta.ip }, tx);
    });
  }

  private async failMfa(auth: AuthContext): Promise<never> {
    const session = await this.prisma.session.update({
      where: { id: auth.sessionId },
      data: { mfaFailedAttempts: { increment: 1 } },
    });
    if (session.mfaFailedAttempts >= MAX_MFA_FAILURES) {
      await this.sessions.revoke(auth.sessionId);
      this.logger.warn(`Session revoked after ${MAX_MFA_FAILURES} wrong TOTP codes [user=${auth.user.id}]`);
      throw new AppError('UNAUTHENTICATED', 'Too many incorrect codes. Please sign in again.');
    }
    throw invalidCode();
  }
}
