import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@reelpool/contracts';
import { Prisma } from '@reelpool/db';
import { AppError } from './app-error.js';

export interface MappedError {
  status: number;
  code: ErrorCode;
  message: string;
  details?: unknown;
  /** True when the error is unexpected and must be logged with its stack. */
  unexpected: boolean;
}

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400: return 'BAD_REQUEST';
    case 401: return 'UNAUTHENTICATED';
    case 403: return 'FORBIDDEN';
    case 404: return 'NOT_FOUND';
    case 409: return 'CONFLICT';
    case 413: return 'PAYLOAD_TOO_LARGE';
    case 422: return 'VALIDATION_FAILED';
    case 429: return 'RATE_LIMITED';
    case 503: return 'SERVICE_UNAVAILABLE';
    default: return status >= 500 ? 'INTERNAL' : 'BAD_REQUEST';
  }
}

const INTERNAL_MESSAGE = 'Something went wrong. Please try again.';

/** Errors raised by Express's body parser carry a `type` and a 4xx `status`. */
function bodyParserError(e: unknown): { status: number; type: string } | undefined {
  if (typeof e !== 'object' || e === null) return undefined;
  const { type, status } = e as { type?: unknown; status?: unknown };
  if (typeof type === 'string' && type.startsWith('entity.') && typeof status === 'number') return { status, type };
  return undefined;
}

/** Maps anything thrown while handling a request to the public error shape. Pure, so it is unit-tested. */
export function mapError(e: unknown): MappedError {
  // Thrown on purpose (e.g. readiness 503): the caller already logged whatever context matters.
  if (e instanceof AppError) {
    return { status: e.status, code: e.code, message: e.message, details: e.details, unexpected: false };
  }

  if (e instanceof HttpException) {
    const status = e.getStatus();
    const code = codeForStatus(status);
    if (status >= 500) return { status, code, message: INTERNAL_MESSAGE, unexpected: true };
    return { status, code, message: e.message, unexpected: false };
  }

  const parser = bodyParserError(e);
  if (parser) {
    if (parser.type === 'entity.too.large') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', unexpected: false };
    }
    return { status: 400, code: 'BAD_REQUEST', message: 'Request body could not be parsed.', unexpected: false };
  }

  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return { status: 409, code: 'CONFLICT', message: 'This resource already exists.', unexpected: false };
    if (e.code === 'P2025') return { status: 404, code: 'NOT_FOUND', message: 'Resource not found.', unexpected: false };
  }

  // Everything else (including a ZodError raised by internal parsing, and SQL invariant
  // violations from the ledger triggers) is a server fault: hide the details from the client.
  return { status: 500, code: 'INTERNAL', message: INTERNAL_MESSAGE, unexpected: true };
}
