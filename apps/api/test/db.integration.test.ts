import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import { loadConfig } from '../src/config/env.js';
import { TEST_SECRETS } from './helpers.js';

// Needs a migrated Postgres at DATABASE_URL. Always runs in CI; locally set RUN_DB_TESTS=1.
const enabled = Boolean(process.env['CI'] || process.env['RUN_DB_TESTS']);

describe.runIf(enabled)('with a real database', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const config = loadConfig({ ...process.env, ...TEST_SECRETS, NODE_ENV: 'test', BRAND_NAME: 'Reelpool' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, config);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health/ready reports the database up', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(res.body).toEqual({ status: 'ok', checks: { database: 'up' } });
  });
});
