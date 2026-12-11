import { z } from 'zod';

/**
 * Stable, machine-readable error codes. Clients branch on `code`, never on `message`
 * (messages are for humans and may be reworded or translated).
 */
export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  /** Signed in, but the email address isn't verified yet. */
  'EMAIL_NOT_VERIFIED',
  /** Signed in, but this session must pass TOTP first (or enrol, if MFA isn't set up). */
  'MFA_REQUIRED',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ValidationIssueSchema = z.object({
  path: z.string().describe('Dot path to the offending field, e.g. "budget.amount". Empty for the root.'),
  code: z.string(),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/** Every non-2xx API response has exactly this body. */
export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
