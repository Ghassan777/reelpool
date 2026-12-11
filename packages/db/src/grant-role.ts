/**
 * Grants a role to an existing user and records it in the audit log. This is how the first
 * admin is made: staff roles can't be chosen at sign-up.
 * Run: pnpm db:grant-role <email> <role> [countryCode]
 */
import { isRoleKey, ROLE_KEYS } from '@reelpool/core';
import { createPrismaClient } from './index.js';

const [emailArg, roleKey, countryCode] = process.argv.slice(2);
const url = process.env['DATABASE_URL'];

if (!emailArg || !roleKey || !isRoleKey(roleKey)) {
  console.error(`Usage: pnpm db:grant-role <email> <${ROLE_KEYS.join('|')}> [countryCode]`);
  process.exit(1);
}
if (!url) throw new Error('DATABASE_URL is not set');

const prisma = createPrismaClient(url);
try {
  const email = emailArg.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No user with email ${email}. Register first, then grant the role.`);
  const role = await prisma.role.findUnique({ where: { key: roleKey } });
  if (!role) throw new Error(`Role ${roleKey} not found. Run pnpm db:seed first.`);

  const scope = countryCode?.toUpperCase() ?? null;
  const existing = await prisma.userRole.findFirst({ where: { userId: user.id, roleId: role.id, countryCode: scope } });
  if (existing) {
    console.log(`${email} already has ${roleKey}${scope ? ` in ${scope}` : ''}.`);
  } else {
    await prisma.$transaction([
      prisma.userRole.create({ data: { userId: user.id, roleId: role.id, countryCode: scope } }),
      prisma.auditLog.create({
        data: {
          action: 'user.role.grant',
          entityType: 'User',
          entityId: user.id,
          after: { role: roleKey, countryCode: scope, source: 'cli' },
        },
      }),
    ]);
    console.log(`Granted ${roleKey}${scope ? ` in ${scope}` : ''} to ${email}.`);
  }
} finally {
  await prisma.$disconnect();
}
