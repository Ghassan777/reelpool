import type { PipeTransform } from '@nestjs/common';
import type { ValidationIssue } from '@reelpool/contracts';
import type { z } from 'zod';
import { AppError } from './app-error.js';

/**
 * Validates a request body/query/param against a shared Zod schema:
 * `@Body(new ZodValidationPipe(CreateThingSchema)) body: CreateThing`.
 */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const issues: ValidationIssue[] = result.error.issues.map((i) => ({
      path: i.path.map(String).join('.'),
      code: i.code,
      message: i.message,
    }));
    throw new AppError('VALIDATION_FAILED', 'Some fields are invalid.', { issues });
  }
}
