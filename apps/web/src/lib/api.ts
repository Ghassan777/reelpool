import { type ErrorCode, ErrorResponseSchema } from '@reelpool/contracts';
import type { z } from 'zod';

/** Where the browser reaches the API. The session cookie is set by the API on its own host. */
export const API_URL = (process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000').replace(/\/+$/, '');

/** An API error, or NETWORK when the API couldn't be reached at all. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly status: number,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field paths the API rejected (VALIDATION_FAILED), e.g. ["email", "password"]. */
  fieldPaths(): string[] {
    const issues = (this.details as { issues?: { path?: unknown }[] } | undefined)?.issues;
    return Array.isArray(issues) ? issues.map((i) => String(i.path ?? '')).filter(Boolean) : [];
  }
}

interface RequestOptions<S extends z.ZodType | undefined> {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Validates the success body. Omit for 204 responses. */
  schema?: S;
  fetchImpl?: typeof fetch;
}

/** Calls the API with the session cookie. Throws ApiError for every failure. */
export async function api<S extends z.ZodType | undefined = undefined>(
  path: string,
  { method = 'GET', body, schema, fetchImpl = fetch }: RequestOptions<S> = {},
): Promise<S extends z.ZodType ? z.infer<S> : void> {
  let res: Response;
  try {
    res = await fetchImpl(`${API_URL}/v1${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('NETWORK', 'The server could not be reached.', 0);
  }

  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(await res.json().catch(() => null));
    if (parsed.success) {
      const { code, message, details, requestId } = parsed.data.error;
      throw new ApiError(code, message, res.status, details, requestId);
    }
    throw new ApiError('INTERNAL', `Unexpected response (${res.status}).`, res.status);
  }

  if (!schema || res.status === 204) return undefined as never;
  return schema.parse(await res.json()) as never;
}
