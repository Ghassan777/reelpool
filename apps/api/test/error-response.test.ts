import { ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@reelpool/db';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../src/common/app-error.js';
import { mapError } from '../src/common/error-response.js';

describe('mapError', () => {
  it('passes AppError through with its status', () => {
    expect(mapError(new AppError('FORBIDDEN', 'No access', { role: 'creator' }))).toEqual({
      status: 403, code: 'FORBIDDEN', message: 'No access', details: { role: 'creator' }, unexpected: false,
    });
  });

  it('does not flag deliberate 5xx AppErrors as unexpected', () => {
    expect(mapError(new AppError('SERVICE_UNAVAILABLE', 'Not ready'))).toMatchObject({ status: 503, unexpected: false });
  });

  it('maps Nest HTTP exceptions by status', () => {
    expect(mapError(new NotFoundException('Nope'))).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Nope' });
    expect(mapError(new ConflictException())).toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(mapError(new HttpException('teapot', 418))).toMatchObject({ status: 418, code: 'BAD_REQUEST' });
  });

  it('hides the message of 5xx HTTP exceptions', () => {
    const m = mapError(new HttpException('db password is hunter2', 502));
    expect(m).toMatchObject({ status: 502, code: 'INTERNAL', unexpected: true });
    expect(m.message).not.toMatch(/hunter2/);
  });

  it('maps body-parser errors', () => {
    expect(mapError(Object.assign(new SyntaxError('bad'), { type: 'entity.parse.failed', status: 400 })))
      .toMatchObject({ status: 400, code: 'BAD_REQUEST', unexpected: false });
    expect(mapError(Object.assign(new Error('big'), { type: 'entity.too.large', status: 413 })))
      .toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('maps known Prisma errors', () => {
    const err = (code: string) => new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: '7' });
    expect(mapError(err('P2002'))).toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(mapError(err('P2025'))).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(mapError(err('P2003'))).toMatchObject({ status: 500, code: 'INTERNAL', unexpected: true });
  });

  it('treats unknown errors, including internal Zod errors, as 500 without leaking details', () => {
    const zodErr = z.string().safeParse(1).error;
    for (const e of [new Error('ledger entries do not sum to zero'), zodErr, 'a string', undefined]) {
      const m = mapError(e);
      expect(m).toMatchObject({ status: 500, code: 'INTERNAL', unexpected: true });
      expect(m.details).toBeUndefined();
      expect(m.message).not.toMatch(/ledger|zero/);
    }
  });
});
