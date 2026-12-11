import type { Permission } from '@reelpool/core';
import type { UserStatus } from '@reelpool/db';
import type { Request } from 'express';

/** Who is calling, resolved from the session cookie on every request. */
export interface AuthContext {
  sessionId: string;
  user: {
    id: string;
    email: string;
    emailVerifiedAt: Date | null;
    status: UserStatus;
    countryCode: string;
    locale: string;
    mfaEnabled: boolean;
  };
  /** countryCode null = global; otherwise the role applies in that country only. */
  roles: { key: string; countryCode: string | null }[];
  permissions: ReadonlySet<Permission>;
  /** This session must pass TOTP before protected routes (staff role, or user turned MFA on). */
  mfaRequired: boolean;
  mfaPassed: boolean;
}

export type AuthedRequest = Request & { auth?: AuthContext };

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export function requestMeta(req: Request): RequestMeta {
  return { ip: req.ip ?? null, userAgent: req.header('user-agent')?.slice(0, 512) ?? null };
}
