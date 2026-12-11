import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorResponseSchema } from '@reelpool/contracts';
import { openApiSchema } from './common/openapi-schema.js';
import type { AppConfig } from './config/env.js';

export const DOCS_PATH = 'docs';

/** Serves Swagger UI at /docs and the spec at /docs/openapi.json. */
export function setupOpenApi(app: INestApplication, config: AppConfig): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle(`${config.brandName} API`)
      .setDescription('Every non-2xx response uses the ErrorResponse body.')
      .setVersion('v1')
      .addCookieAuth(config.nodeEnv === 'production' ? '__Host-sid' : 'sid')
      .build(),
  );

  // Document the shared error body once and attach it as the default response of every operation.
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ErrorResponse: openApiSchema(ErrorResponseSchema) },
  };
  for (const pathItem of Object.values(document.paths)) {
    for (const op of [pathItem.get, pathItem.post, pathItem.put, pathItem.patch, pathItem.delete]) {
      if (op && !op.responses['default']) {
        op.responses['default'] = {
          description: 'Error',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
        };
      }
    }
  }

  SwaggerModule.setup(DOCS_PATH, app, document, { jsonDocumentUrl: `${DOCS_PATH}/openapi.json` });
}
