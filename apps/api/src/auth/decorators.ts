import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@reelpool/core';
import type { AuthContext, AuthedRequest } from './auth-context.js';

export const IS_PUBLIC = 'auth:public';
export const ALLOW_UNVERIFIED = 'auth:allowUnverified';
export const ALLOW_PENDING_MFA = 'auth:allowPendingMfa';
export const REQUIRED_PERMISSIONS = 'auth:permissions';

/** Routes are authenticated by default. This opts a route (or controller) out. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Signed-in users whose email isn't verified yet may call this route. */
export const AllowUnverified = () => SetMetadata(ALLOW_UNVERIFIED, true);
/** Sessions that still owe a TOTP code may call this route (MFA setup/verify, me, logout). */
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA, true);
/** The caller needs every listed permission. */
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(REQUIRED_PERMISSIONS, permissions);

/** The resolved AuthContext. Only valid on authenticated routes (the guard guarantees it exists). */
export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const auth = ctx.switchToHttp().getRequest<AuthedRequest>().auth;
  if (!auth) throw new Error('CurrentAuth used on a route without an authenticated session');
  return auth;
});
