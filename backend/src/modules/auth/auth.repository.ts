import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';

export class AuthRepository {
  public async findUserForAuthByCode(userCode: string) {
    return prisma.user.findUnique({
      where: { userCode },
      include: {
        credential: true,
      },
    });
  }

  public async findUserForPasswordChange(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      include: {
        credential: true,
      },
    });
  }

  /**
   * Atomically increments failed_login_attempts and sets locked_until if threshold is reached.
   * Prevents concurrent failed login requests from bypassing account lockout.
   */
  public async recordFailedAttemptAtomic(
    userId: string,
    maxAttempts: number,
    lockoutMinutes: number,
    now: Date = new Date()
  ): Promise<{ failedLoginAttempts: number; lockedUntil: Date | null; newlyLocked: boolean }> {
    const lockUntil = new Date(now.getTime() + lockoutMinutes * 60 * 1000);

    const rows = await prisma.$queryRaw<
      Array<{ failed_login_attempts: number; locked_until: Date | null; newly_locked: boolean }>
    >(Prisma.sql`
      UPDATE "user_credentials"
      SET
        "failed_login_attempts" = CASE
          WHEN "locked_until" IS NOT NULL AND "locked_until" <= ${now} THEN 1
          ELSE "failed_login_attempts" + 1
        END,
        "locked_until" = CASE
          WHEN (
            CASE
              WHEN "locked_until" IS NOT NULL AND "locked_until" <= ${now} THEN 1
              ELSE "failed_login_attempts" + 1
            END
          ) >= ${maxAttempts} THEN ${lockUntil}
          ELSE NULL
        END,
        "updated_at" = ${now}
      WHERE "user_id" = ${userId}::uuid
      RETURNING
        "failed_login_attempts",
        "locked_until",
        ("failed_login_attempts" = ${maxAttempts}) AS "newly_locked"
    `);

    if (!rows || rows.length === 0) {
      return { failedLoginAttempts: 0, lockedUntil: null, newlyLocked: false };
    }

    return {
      failedLoginAttempts: rows[0].failed_login_attempts,
      lockedUntil: rows[0].locked_until,
      newlyLocked: Boolean(rows[0].newly_locked),
    };
  }

  public async resetLockoutAndRecordLogin(
    userId: string,
    now: Date = new Date(),
    tx: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<void> {
    await tx.userCredential.update({
      where: { userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });
  }
}

export const authRepository = new AuthRepository();
