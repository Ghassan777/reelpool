import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@reelpool/core';
import { AppError } from '../common/app-error.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';
import type { AuthedRequest } from './auth-context.js';
import { ALLOW_PENDING_MFA, ALLOW_UNVERIFIED, IS_PUBLIC, REQUIRED_PERMISSIONS } from './decorators.js';
import { SessionService } from './session.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard. In order:
 *  1. CSRF: state-changing requests from a browser must come from an allowed web origin.
 *  2. Session: resolves the cookie (on public routes too, so they can see who is calling).
 *  3. Unless @Public: signed in, MFA passed if required, email verified, permissions held.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const flag = (key: string) =>
      this.reflector.getAllAndOverride<boolean | undefined>(key, [context.getHandler(), context.getClass()]) === true;

    this.checkOrigin(req);

    const cookies = req.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[this.sessions.cookieName];
    const auth = typeof token === 'string' && token.length > 0 ? await this.sessions.resolve(token) : null;
    if (auth) req.auth = auth;

    if (flag(IS_PUBLIC)) return true;
    if (!auth) throw new AppError('UNAUTHENTICATED', 'Please sign in.');

    if (auth.mfaRequired && !auth.mfaPassed && !flag(ALLOW_PENDING_MFA)) {
      throw new AppError('MFA_REQUIRED', 'Enter your two-factor code to continue.', { mfaEnabled: auth.user.mfaEnabled });
    }
    if (auth.user.status !== 'ACTIVE' && !flag(ALLOW_UNVERIFIED)) {
      throw new AppError('EMAIL_NOT_VERIFIED', 'Please verify your email address first.');
    }

    const required =
      this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, [context.getHandler(), context.getClass()]) ?? [];
    const missing = required.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) throw new AppError('FORBIDDEN', "You don't have permission to do that.");

    return true;
  }

  /**
   * SameSite=Lax already keeps the cookie off cross-site POSTs; this also blocks same-site
   * (sibling subdomain) and old-browser cases. Requests without Origin (server-to-server,
   * mobile apps) are allowed: without a browser there is no ambient cookie to abuse.
   */
  private checkOrigin(req: AuthedRequest): void {
    if (SAFE_METHODS.has(req.method)) return;
    const origin = req.header('origin');
    const fetchSite = req.header('sec-fetch-site');
    const blocked = origin ? !this.config.webOrigins.includes(origin) : fetchSite === 'cross-site';
    if (blocked) {
      throw new AppError('FORBIDDEN', 'Cross-origin request blocked.');
    }
  }
}
