import { Controller, Get, Logger } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import {
  type LivenessResponse,
  LivenessResponseSchema,
  type ReadinessResponse,
  ReadinessResponseSchema,
} from '@reelpool/contracts';
import { Public } from '../auth/decorators.js';
import { AppError } from '../common/app-error.js';
import { openApiSchema } from '../common/openapi-schema.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DB_CHECK_TIMEOUT_MS = 2000;

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Liveness: the process is up. Does not touch the database.' })
  @ApiOkResponse({ schema: openApiSchema(LivenessResponseSchema) })
  live(): LivenessResponse {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: the API can serve traffic (database reachable).' })
  @ApiOkResponse({ schema: openApiSchema(ReadinessResponseSchema) })
  @ApiServiceUnavailableResponse({ description: 'A dependency is down.' })
  async ready(): Promise<ReadinessResponse> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`timed out after ${DB_CHECK_TIMEOUT_MS}ms`)), DB_CHECK_TIMEOUT_MS);
        }),
      ]);
    } catch (e) {
      this.logger.warn(`Database check failed: ${e instanceof Error ? e.message : String(e)}`);
      throw new AppError('SERVICE_UNAVAILABLE', 'The service is not ready.', { checks: { database: 'down' } });
    } finally {
      clearTimeout(timer);
    }
    return { status: 'ok', checks: { database: 'up' } };
  }
}
