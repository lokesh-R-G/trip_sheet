import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../backend/src/shared/database/prisma.js';

export const BOOTSTRAP_ADMIN_USER_CODE = '0001';
export const BCRYPT_COST_FACTOR = 12;

export interface BootstrapSeedOptions {
  initialPassword?: string;
  fullName?: string;
  email?: string;
}

export interface BootstrapSeedResult {
  action: 'created' | 'already_exists';
  userId: string;
  userCode: string;
}

/**
 * Idempotently seeds the bootstrap super administrator (`0001`).
 * - Never hardcodes a fallback password.
 * - Never overwrites existing credentials or administrator configuration.
 * - Executes identity, credential, and audit log creation atomically.
 */
export async function seedBootstrapAdmin(
  client: PrismaClient = defaultPrisma,
  options: BootstrapSeedOptions = {}
): Promise<BootstrapSeedResult> {
  const existing = await client.user.findUnique({
    where: { userCode: BOOTSTRAP_ADMIN_USER_CODE },
    include: { credential: true },
  });

  if (existing) {
    if (!existing.credential) {
      throw new Error(
        `Bootstrap administrator (${BOOTSTRAP_ADMIN_USER_CODE}) exists without a credential record. Manual intervention required.`
      );
    }
    return {
      action: 'already_exists',
      userId: existing.id,
      userCode: existing.userCode,
    };
  }

  const rawPassword = options.initialPassword ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!rawPassword || rawPassword.trim().length === 0) {
    throw new Error(
      'BOOTSTRAP_ADMIN_PASSWORD environment variable is required to seed bootstrap administrator (0001).'
    );
  }

  // Enforce bcrypt 72-byte input limit without silent truncation
  if (Buffer.byteLength(rawPassword, 'utf8') > 72) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD exceeds the 72-byte bcrypt limit.');
  }

  const passwordHash = await bcrypt.hash(rawPassword, BCRYPT_COST_FACTOR);
  const now = new Date();
  const fullName = options.fullName || process.env.BOOTSTRAP_ADMIN_NAME || 'System Super Administrator';
  const email = options.email || process.env.BOOTSTRAP_ADMIN_EMAIL || 'bootstrap-admin@system.local';

  const created = await client.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        userCode: BOOTSTRAP_ADMIN_USER_CODE,
        fullName,
        email,
        status: 'active',
        isActivated: true,
        activatedAt: now,
        isBootstrapAdmin: true,
        credential: {
          create: {
            passwordHash,
            mustChangePassword: true,
            passwordUpdatedAt: now,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        entityType: 'User',
        entityId: user.id,
        entityLabel: `${user.userCode} - ${user.fullName}`,
        action: 'BOOTSTRAP_ADMIN_SEEDED',
        previousValue: undefined,
        newValue: {
          userCode: user.userCode,
          fullName: user.fullName,
          email: user.email,
          status: user.status,
          isActivated: user.isActivated,
          isBootstrapAdmin: user.isBootstrapAdmin,
          mustChangePassword: true,
        },
        reason: 'Idempotent Phase 1 bootstrap super administrator initialization',
        changedBy: 'SYSTEM_SEED',
      },
    });

    return user;
  });

  return {
    action: 'created',
    userId: created.id,
    userCode: created.userCode,
  };
}

// Execute when run directly via CLI (e.g. `npx tsx scripts/seed-bootstrap-admin.ts`)
const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/seed-bootstrap-admin.ts');

if (isDirectExecution) {
  seedBootstrapAdmin(defaultPrisma)
    .then(async (res) => {
      console.log(`Bootstrap admin (${res.userCode}) status: ${res.action} [id=${res.userId}]`);
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Bootstrap admin seed failed:', (err as Error).message);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
