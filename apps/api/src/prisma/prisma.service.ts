import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, prismaAdapter } from '@reelpool/db';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';

/**
 * The one Prisma client for the process. It connects lazily on first query, so the API boots
 * even while the database is down; /health/ready reports that state.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({ adapter: prismaAdapter(config.databaseUrl) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
