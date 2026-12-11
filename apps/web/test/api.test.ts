import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, api } from '../src/lib/api';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('api client', () => {
  it('sends JSON with credentials and parses the success body', async () => {
    const fetchImpl = vi.fn(async () => json(200, { ok: true }));
    const out = await api('/thing', { method: 'POST', body: { a: 1 }, schema: z.object({ ok: z.boolean() }), fetchImpl });
    expect(out).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith('http://localhost:4000/v1/thing', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
    });
  });

  it('turns the error format into ApiError with field paths', async () => {
    const fetchImpl = vi.fn(async () =>
      json(400, { error: { code: 'VALIDATION_FAILED', message: 'x', details: { issues: [{ path: 'email', code: 'invalid', message: 'x' }] }, requestId: 'r1' } }),
    );
    const err = await api('/x', { fetchImpl }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('VALIDATION_FAILED');
    expect((err as ApiError).fieldPaths()).toEqual(['email']);
    expect((err as ApiError).requestId).toBe('r1');
  });

  it('reports network failures and malformed errors', async () => {
    const down = await api('/x', { fetchImpl: vi.fn(async () => { throw new TypeError('fetch failed'); }) }).catch((e: unknown) => e);
    expect((down as ApiError).code).toBe('NETWORK');
    const html = await api('/x', { fetchImpl: vi.fn(async () => new Response('<html>', { status: 502 })) }).catch((e: unknown) => e);
    expect((html as ApiError).code).toBe('INTERNAL');
  });

  it('returns nothing for 204', async () => {
    expect(await api('/x', { method: 'POST', fetchImpl: vi.fn(async () => new Response(null, { status: 204 })) })).toBeUndefined();
  });
});
