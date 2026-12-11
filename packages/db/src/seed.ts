/**
 * Idempotent reference-data seed: countries, roles, permissions, role→permission links.
 * Safe to run on every deploy. Roles and permissions come from packages/core/src/access.ts;
 * links no longer in the catalogue are removed so the database matches the code.
 * Run: pnpm db:seed
 */
import { PERMISSIONS, ROLES, ROLE_KEYS } from '@reelpool/core';
import { createPrismaClient } from './index.js';

/** isActive is only set on first insert: activating a market later is an admin decision, not a deploy. */
const COUNTRIES = [
  { code: 'LB', name: 'Lebanon', timezone: 'Asia/Beirut', defaultLocale: 'en', isActive: true },
  { code: 'AE', name: 'United Arab Emirates', timezone: 'Asia/Dubai', defaultLocale: 'en', isActive: false },
  { code: 'SA', name: 'Saudi Arabia', timezone: 'Asia/Riyadh', defaultLocale: 'ar', isActive: false },
] as const;

/**
 * Global business-rule defaults (Setting rows, countryCode null). Inserted once and never
 * overwritten: after that, admins own the values. Campaigns snapshot them when created/funded.
 * Accepted by Ghassan 2026-12-11 (ADR 0002).
 */
export const DEFAULT_SETTINGS = {
  'campaign.defaultCommissionBps': 2000,
  'campaign.defaultMaxShareBps': 3000,
  'campaign.defaultMinEligibleViews': 1000,
  /** refund | rollover | business_choice */
  'campaign.unspentPoolPolicy': 'business_choice',
  'campaign.refundCommissionOnUnspent': true,
} as const;

export async function seedReferenceData(databaseUrl: string): Promise<void> {
  const prisma = createPrismaClient(databaseUrl);
  try {
    await prisma.$transaction(async (tx) => {
      for (const c of COUNTRIES) {
        await tx.country.upsert({
          where: { code: c.code },
          create: { ...c, currency: 'USD' },
          update: { name: c.name, timezone: c.timezone },
        });
      }

      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        // Prisma can't upsert on a unique key containing NULL, so check first.
        const existing = await tx.setting.findFirst({ where: { key, countryCode: null } });
        if (!existing) await tx.setting.create({ data: { key, value } });
      }

      for (const key of PERMISSIONS) {
        await tx.permission.upsert({ where: { key }, create: { key }, update: {} });
      }

      for (const key of ROLE_KEYS) {
        const def = ROLES[key];
        const role = await tx.role.upsert({ where: { key }, create: { key, name: def.name }, update: { name: def.name } });
        const perms = await tx.permission.findMany({ where: { key: { in: [...def.permissions] } }, select: { id: true } });
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
          skipDuplicates: true,
        });
        await tx.rolePermission.deleteMany({
          where: { roleId: role.id, permission: { key: { notIn: [...def.permissions] } } },
        });
      }
    });
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set');
  await seedReferenceData(url);
  console.log(`Seeded ${COUNTRIES.length} countries, ${PERMISSIONS.length} permissions, ${ROLE_KEYS.length} roles, ${Object.keys(DEFAULT_SETTINGS).length} settings.`);
}
