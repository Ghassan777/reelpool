import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

/** Turns a shared Zod schema into an OpenAPI 3.0 schema, so docs and validation can't drift. */
export function openApiSchema(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'output' }) as SchemaObject;
}
