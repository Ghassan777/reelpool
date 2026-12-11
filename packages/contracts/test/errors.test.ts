import { describe, expect, it } from 'vitest';
import { ErrorResponseSchema } from '../src/index.js';

describe('ErrorResponseSchema', () => {
  it('accepts a well-formed error body', () => {
    const body = { error: { code: 'NOT_FOUND', message: 'Not found', requestId: 'r1' } };
    expect(ErrorResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects unknown error codes', () => {
    const body = { error: { code: 'TEAPOT', message: 'x', requestId: 'r1' } };
    expect(ErrorResponseSchema.safeParse(body).success).toBe(false);
  });

  it('requires a request id', () => {
    expect(ErrorResponseSchema.safeParse({ error: { code: 'INTERNAL', message: 'x' } }).success).toBe(false);
  });
});
