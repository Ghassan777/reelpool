import { Inject, Injectable } from '@nestjs/common';
import { permissionsFor, requiresMfa } from '@reelpool/core';
import type { Prisma } from '@reelpool/db';
import type { CookieOptions } from 'express';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext, RequestMeta } from './auth-context.js';
import { hashToken, randomToken } from './crypto.js';

/** lastSeenAt is refreshed at most this often, to avoid a write on every request. */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Opaque random token in an httpOnly cookie; the database keeps only its HMAC. */
@Injectable()
export class SessionService {
  /** __Host- pins the cookie to the API host over HTTPS (no Domain, Path=/). Needs HTTPS, so production only. */
  readonly cookieName: string;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.cookieName = config.nodeEnv === 'production' ? '__Host-sid' : 'sid';
  }

  cookieOptions(expiresAt: Date): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.nodeEnv === 'production',
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    };
  }

  clearCookieOptions(): CookieOptions {
    const { expires: _, ...rest } = this.cookieOptions(new Date(0));
    return rest;
  }

  hash(token: string): string {
    return hashToken(this.config.sessionSecret, token);
  }

  async create(
    userId: string,
    staff: boolean,
    meta: RequestMeta,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + (staff ? this.config.staffSessionTtlMs : this.config.sessionTtlMs));
    await tx.session.create({
      data: { userId, tokenHash: this.hash(token), ip: meta.ip, userAgent: meta.userAgent, expiresAt },
    });
    return { token, expiresAt };
  }

  /** Returns the caller's context, or null if the token is unknown, expired, idle, revoked or the user is blocked. */
  async resolve(token: string): Promise<AuthContext | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: this.hash(token) },
      include: { user: { include: { roles: { include: { role: true } } } } },
    });
    if (!session || session.revokedAt) return null;

    const now = Date.now();
    if (now >= session.expiresAt.getTime()) return null;
    if (now - session.lastSeenAt.getTime() > this.config.sessionIdleMs) return null;

    const { user } = session;
    if (user.status === 'SUSPENDED' || user.status === 'DELETED') return null;

    const roles = user.roles.map((r) => ({ key: r.role.key, countryCode: r.countryCode }));
    const roleKeys = roles.map((r) => r.key);
    const staff = requiresMfa(roleKeys);
    // A role granted mid-session takes effect now, including the shorter staff lifetime.
    if (staff && now - session.createdAt.getTime() > this.config.staffSessionTtlMs) return null;

    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
    }

    return {
      sessionId: session.id,
      user: {
        id: user.id,
        email: user.email,
        emailVerifiedAt: user.emailVerifiedAt,
        status: user.status,
        countryCode: user.countryCode,
        locale: user.locale,
        mfaEnabled: user.mfaEnabledAt !== null,
      },
      roles,
      permissions: permissionsFor(roleKeys),
      mfaRequired: staff || user.mfaEnabledAt !== null,
      mfaPassed: session.mfaPassed,
    };
  }

  async revokeByToken(token: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: this.hash(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count;
  }
}
