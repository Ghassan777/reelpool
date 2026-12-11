import { z } from 'zod';

export const LivenessResponseSchema = z.object({ status: z.literal('ok') });
export type LivenessResponse = z.infer<typeof LivenessResponseSchema>;

export const ReadinessResponseSchema = z.object({
  status: z.literal('ok'),
  checks: z.object({ database: z.literal('up') }),
});
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
