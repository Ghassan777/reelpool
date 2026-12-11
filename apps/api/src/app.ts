import { type INestApplication, RequestMethod } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { requestIdMiddleware } from './common/request-id.js';
import type { AppConfig } from './config/env.js';
import { DOCS_PATH, setupOpenApi } from './openapi.js';

export const API_PREFIX = 'v1';

/** HTTP setup shared by main.ts and the tests, so tests exercise the real pipeline. */
export function configureApp(app: INestApplication, config: AppConfig): void {
  const apiHelmet = helmet();
  // Swagger UI needs inline styles/scripts; it only exists outside production by default.
  const docsHelmet = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith(`/${DOCS_PATH}`) ? docsHelmet : apiHelmet)(req, res, next),
  );
  app.use(requestIdMiddleware);
  app.enableCors({ origin: config.webOrigins, credentials: true });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });
  if (config.apiDocsEnabled) setupOpenApi(app, config);
}
