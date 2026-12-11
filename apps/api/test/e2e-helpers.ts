import { randomUUID } from 'node:crypto';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app.js';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config/env.js';
import { EMAIL_SENDER, type EmailMessage, type EmailSender } from '../src/email/email.sender.js';

/** Real-database suites run in CI, or locally with RUN_DB_TESTS=1. */
export const dbTestsEnabled = Boolean(process.env['CI'] || process.env['RUN_DB_TESTS']);
export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'correct horse battery staple';

/** Unique email domain per suite run, so rows can be cleaned up by suffix. */
export function testDomain(): string {
  return `${randomUUID().slice(0, 8)}.example.test`;
}

export class RecordingEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];
  async send(m: EmailMessage): Promise<void> {
    this.sent.push(m);
  }
  lastTo(to: string): EmailMessage | undefined {
    return this.sent.filter((m) => m.to === to).at(-1);
  }
  /** Token from the last link emailed to `to` (verification or invitation). */
  tokenFor(to: string): string {
    const match = this.lastTo(to)?.text.match(/token=([A-Za-z0-9_-]+)/);
    if (!match?.[1]) throw new Error(`No link emailed to ${to}`);
    return match[1];
  }
}

export async function buildApp(config: AppConfig, emails: EmailSender, extraModules: Type[] = []): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config), ...extraModules] })
    .overrideProvider(EMAIL_SENDER)
    .useValue(emails)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app, config);
  await app.init();
  return app;
}

export type Agent = ReturnType<typeof request.agent>;

/** A browser-like client: keeps cookies and sends the web app's Origin on writes. */
export function client(app: INestApplication) {
  const a = request.agent(app.getHttpServer());
  return {
    agent: a,
    get: (path: string) => a.get(`/v1${path}`),
    post: (path: string, body?: object) => a.post(`/v1${path}`).set('origin', ORIGIN).send(body ?? {}),
    patch: (path: string, body?: object) => a.patch(`/v1${path}`).set('origin', ORIGIN).send(body ?? {}),
    delete: (path: string) => a.delete(`/v1${path}`).set('origin', ORIGIN),
  };
}
