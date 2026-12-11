import { z } from 'zod';

/** Normalised the same way the database CHECK requires: trimmed, lower-case. */
export const EmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/**
 * NIST 800-63B style: length over composition rules. 12+ characters, no forced symbols.
 * Max 128 bounds hashing cost.
 */
export const NewPasswordSchema = z.string().min(12, 'Use at least 12 characters.').max(128);

export const SELF_SERVICE_ACCOUNT_TYPES = ['creator', 'business'] as const;
export const LOCALES = ['en', 'ar'] as const;

export const RegisterRequestSchema = z.object({
  email: EmailSchema,
  password: NewPasswordSchema,
  accountType: z.enum(SELF_SERVICE_ACCOUNT_TYPES),
  countryCode: z.string().trim().toUpperCase().length(2),
  locale: z.enum(LOCALES).default('en'),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

/**
 * Same body whether or not the email was already registered (no account enumeration).
 * `verification_skipped` only in development when email verification is switched off.
 */
export const RegisterResponseSchema = z.object({ status: z.enum(['verification_sent', 'verification_skipped']) });
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

export const LoginRequestSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const VerifyEmailRequestSchema = z.object({ token: z.string().min(20).max(200) });
export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

export const VerifyEmailResponseSchema = z.object({ status: z.literal('verified') });
export type VerifyEmailResponse = z.infer<typeof VerifyEmailResponseSchema>;

export const MfaCodeRequestSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') });
export type MfaCodeRequest = z.infer<typeof MfaCodeRequestSchema>;

export const MfaSetupResponseSchema = z.object({
  /** Render as a QR code for authenticator apps. */
  otpauthUri: z.string(),
  /** Base32 secret, for manual entry. */
  secret: z.string(),
});
export type MfaSetupResponse = z.infer<typeof MfaSetupResponseSchema>;

export const MeResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    status: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DELETED']),
    countryCode: z.string(),
    locale: z.string(),
    mfaEnabled: z.boolean(),
  }),
  roles: z.array(z.object({ key: z.string(), countryCode: z.string().nullable() })),
  permissions: z.array(z.string()),
  session: z.object({
    /** The user must pass TOTP in this session (staff, or MFA turned on). */
    mfaRequired: z.boolean(),
    mfaPassed: z.boolean(),
  }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;
