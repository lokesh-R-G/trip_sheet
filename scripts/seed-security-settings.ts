import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../backend/src/shared/database/prisma.js';

export const GLOBAL_SECURITY_POLICY_KEY = 'GLOBAL';

export interface SecuritySettingsSeedResult {
  action: 'created' | 'already_exists';
  id: string;
  version: number;
}

/**
 * Idempotently seeds the initial GLOBAL security policy in `security_settings`.
 * - Preserves existing administrator-customized values on repeated runs.
 * - Never overwrites an existing policy record.
 */
export async function seedSecuritySettings(
  client: PrismaClient = defaultPrisma
): Promise<SecuritySettingsSeedResult> {
  const existing = await client.securitySettings.findUnique({
    where: { singletonKey: GLOBAL_SECURITY_POLICY_KEY },
  });

  if (existing) {
    return {
      action: 'already_exists',
      id: existing.id,
      version: existing.version,
    };
  }

  const created = await client.$transaction(async (tx) => {
    const policy = await tx.securitySettings.create({
      data: {
        singletonKey: GLOBAL_SECURITY_POLICY_KEY,
        version: 1,
        idleTimeoutMinutes: 30,
        absoluteLifetimeHours: 12,
        activityThrottleSeconds: 60,
        sessionWarningMinutes: 2,
        maxConcurrentSessions: 3,
        concurrentSessionPolicy: 'deny_new',
        maxFailedLoginAttempts: 5,
        lockoutDurationMinutes: 15,
        rateLimitMaxPerIp: 30,
        rateLimitMaxPerUser: 10,
        rateLimitWindowMinutes: 15,
        minPasswordLength: 12,
        maxBcryptBytes: 72,
        rejectCommonPasswords: true,
        prohibitPasswordReuse: true,
        otpLength: 6,
        otpValidityMinutes: 10,
        maxOtpAttempts: 5,
        otpResendCooldownSeconds: 60,
        maxOtpPerAccountPerHour: 5,
        maxOtpPerIpPerHour: 20,
      },
    });

    await tx.auditLog.create({
      data: {
        entityType: 'SecuritySettings',
        entityId: policy.id,
        entityLabel: 'GLOBAL Security Policy v1',
        action: 'SECURITY_SETTINGS_SEEDED',
        newValue: {
          version: policy.version,
          idleTimeoutMinutes: policy.idleTimeoutMinutes,
          absoluteLifetimeHours: policy.absoluteLifetimeHours,
          maxConcurrentSessions: policy.maxConcurrentSessions,
          maxFailedLoginAttempts: policy.maxFailedLoginAttempts,
          minPasswordLength: policy.minPasswordLength,
          otpLength: policy.otpLength,
        },
        reason: 'Idempotent Phase 4 initial security policy seed',
        changedBy: 'SYSTEM_SEED',
      },
    });

    return policy;
  });

  return {
    action: 'created',
    id: created.id,
    version: created.version,
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/seed-security-settings.ts');

if (isDirectExecution) {
  seedSecuritySettings(defaultPrisma)
    .then(async (res) => {
      console.log(`SecuritySettings (${GLOBAL_SECURITY_POLICY_KEY}) status: ${res.action} [v${res.version}]`);
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('SecuritySettings seed failed:', (err as Error).message);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
