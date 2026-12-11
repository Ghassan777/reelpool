import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/client/client.js';

export * from '../generated/client/client.js';

/** The node-postgres driver adapter Prisma 7 needs. Use when extending PrismaClient. */
export function prismaAdapter(connectionString: string): PrismaPg {
  return new PrismaPg({ connectionString });
}

/** Creates a Prisma client over node-postgres. Callers own the lifecycle ($disconnect). */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: prismaAdapter(connectionString) });
}
