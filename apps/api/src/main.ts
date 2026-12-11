import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { configureApp } from './app.js';
import { AppModule } from './app.module.js';
import { ConfigError, loadConfig } from './config/env.js';
import { DOCS_PATH } from './openapi.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig(process.env);
  const app = await NestFactory.create(AppModule.forRoot(config));
  configureApp(app, config);
  app.enableShutdownHooks();
  await app.listen(config.port);

  const logger = new Logger('Bootstrap');
  logger.log(`API listening on http://localhost:${config.port} (${config.nodeEnv})`);
  if (config.apiDocsEnabled) logger.log(`OpenAPI docs at http://localhost:${config.port}/${DOCS_PATH}`);
}

bootstrap().catch((e: unknown) => {
  // Config errors are expected operator mistakes: print the message, not a stack trace.
  console.error(e instanceof ConfigError ? e.message : e);
  process.exit(1);
});
