import { Body, Controller, Get, type INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ErrorResponseSchema } from '@reelpool/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { AppError } from '../src/common/app-error.js';
import { Public } from '../src/auth/decorators.js';
import { ZodValidationPipe } from '../src/common/zod-validation.pipe.js';
import { type AppConfig, loadConfig } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CreateThing = z.object({ name: z.string().min(1), amountCents: z.int().nonnegative() });

@Public()
@Controller('test')
class ProbeController {
  @Post('things')
  create(@Body(new ZodValidationPipe(CreateThing)) body: z.infer<typeof CreateThing>) {
    return body;
  }

  @Get('app-error')
  appError() {
    throw new AppError('CONFLICT', 'Campaign already funded.', { campaignId: 'c1' });
  }

  @Get('crash')
  crash() {
    throw new Error('internal detail that must not leak');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

const config: AppConfig = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://unused:unused@localhost:1/unused',
  BRAND_NAME: 'Reelpool',
  API_DOCS_ENABLED: 'true',
  SESSION_SECRET: 'test-session-secret-at-least-32-chars',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
});

const fakePrisma = { $queryRaw: vi.fn(), $disconnect: vi.fn(), onModuleDestroy: vi.fn() };

let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config), ProbeModule] })
    .overrideProvider(PrismaService)
    .useValue(fakePrisma)
    .compile();
  app = moduleRef.createNestApplication({ logger: false });
  configureApp(app, config);
  await app.init();
});

afterAll(async () => {
  await app.close();
});

function expectErrorBody(body: unknown, code: string) {
  const parsed = ErrorResponseSchema.parse(body);
  expect(parsed.error.code).toBe(code);
  return parsed.error;
}

describe('health', () => {
  it('GET /health is up without touching the database', async () => {
    fakePrisma.$queryRaw.mockClear();
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(fakePrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('GET /health/ready is 200 when the database answers', async () => {
    fakePrisma.$queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(res.body).toEqual({ status: 'ok', checks: { database: 'up' } });
  });

  it('GET /health/ready is 503 in the error format when the database is down', async () => {
    fakePrisma.$queryRaw.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await request(app.getHttpServer()).get('/health/ready').expect(503);
    const error = expectErrorBody(res.body, 'SERVICE_UNAVAILABLE');
    expect(error.details).toEqual({ checks: { database: 'down' } });
  });

  it('is not served under the /v1 prefix', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(404);
  });
});

describe('request id', () => {
  it('generates one and echoes it in the header and error body', async () => {
    const res = await request(app.getHttpServer()).get('/v1/nope').expect(404);
    const id = res.headers['x-request-id'];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(expectErrorBody(res.body, 'NOT_FOUND').requestId).toBe(id);
  });

  it('keeps a safe caller-supplied id and replaces an unsafe one', async () => {
    const ok = await request(app.getHttpServer()).get('/health').set('x-request-id', 'lb-abc123456').expect(200);
    expect(ok.headers['x-request-id']).toBe('lb-abc123456');
    const bad = await request(app.getHttpServer()).get('/health').set('x-request-id', '<script>alert(1)</script>');
    expect(bad.headers['x-request-id']).not.toContain('<');
  });
});

describe('error format', () => {
  it('validates bodies with shared Zod schemas', async () => {
    const ok = await request(app.getHttpServer()).post('/v1/test/things').send({ name: 'A', amountCents: 500 }).expect(201);
    expect(ok.body).toEqual({ name: 'A', amountCents: 500 });

    const res = await request(app.getHttpServer()).post('/v1/test/things').send({ name: '', amountCents: 1.5 }).expect(400);
    const error = expectErrorBody(res.body, 'VALIDATION_FAILED');
    const paths = (error.details as { issues: { path: string }[] }).issues.map((i) => i.path).sort();
    expect(paths).toEqual(['amountCents', 'name']);
  });

  it('rejects malformed JSON as BAD_REQUEST', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/test/things')
      .set('content-type', 'application/json')
      .send('{"name":')
      .expect(400);
    expectErrorBody(res.body, 'BAD_REQUEST');
  });

  it('returns AppError code, message and details', async () => {
    const res = await request(app.getHttpServer()).get('/v1/test/app-error').expect(409);
    const error = expectErrorBody(res.body, 'CONFLICT');
    expect(error.message).toBe('Campaign already funded.');
    expect(error.details).toEqual({ campaignId: 'c1' });
  });

  it('hides unexpected errors behind INTERNAL', async () => {
    const res = await request(app.getHttpServer()).get('/v1/test/crash').expect(500);
    const error = expectErrorBody(res.body, 'INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('internal detail');
    expect(error.details).toBeUndefined();
  });
});

describe('security headers and CORS', () => {
  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows the configured web origin with credentials only', async () => {
    const ok = await request(app.getHttpServer()).get('/health').set('origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app.getHttpServer()).get('/health').set('origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('OpenAPI', () => {
  it('serves the spec with health routes and the shared error schema', async () => {
    const res = await request(app.getHttpServer()).get('/docs/openapi.json').expect(200);
    expect(res.body.info.title).toBe('Reelpool API');
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/health', '/health/ready']));
    expect(res.body.components.schemas.ErrorResponse.properties.error.properties.code.enum).toContain('NOT_FOUND');
    expect(res.body.paths['/health/ready'].get.responses.default.content['application/json'].schema.$ref)
      .toBe('#/components/schemas/ErrorResponse');
  });

  it('serves Swagger UI', async () => {
    const res = await request(app.getHttpServer()).get('/docs').redirects(1).expect(200);
    expect(res.text).toContain('swagger');
  });
});
