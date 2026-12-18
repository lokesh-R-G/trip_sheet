import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import { OtpPurpose } from './otp.config.js';

type DbClient = Prisma.TransactionClient | typeof prisma;

export class OtpRepository {
  public async countRecentChallengesForUser(
    userId: string,
    purpose: OtpPurpose,
    since: Date,
    db: DbClient = prisma
  ): Promise<number> {
    return db.userOtpChallenge.count({
      where: {
        userId,
        purpose,
        createdAt: { gte: since },
      },
    });
  }

  public async findLatestChallengeForUser(
    userId: string,
    purpose: OtpPurpose,
    db: DbClient = prisma
  ) {
    return db.userOtpChallenge.findFirst({
      where: { userId, purpose },
      orderBy: { createdAt: 'desc' },
    });
  }

  public async invalidateOutstandingChallenges(
    userId: string,
    purpose: OtpPurpose,
    reason: string,
    now: Date = new Date(),
    db: DbClient = prisma
  ) {
    return db.userOtpChallenge.updateMany({
      where: {
        userId,
        purpose,
        consumedAt: null,
        invalidatedAt: null,
      },
      data: {
        invalidatedAt: now,
        invalidationReason: reason,
      },
    });
  }

  public async invalidateAllChallengesForUser(
    userId: string,
    reason: string,
    now: Date = new Date(),
    db: DbClient = prisma
  ) {
    return db.userOtpChallenge.updateMany({
      where: {
        userId,
        consumedAt: null,
        invalidatedAt: null,
      },
      data: {
        invalidatedAt: now,
        invalidationReason: reason,
      },
    });
  }

  public async createChallenge(
    data: {
      id: string;
      userId: string;
      purpose: OtpPurpose;
      otpHash: string;
      emailSnapshot: string;
      otpLength: number;
      maxAttempts: number;
      expiresAt: Date;
      requestIp?: string | null;
    },
    db: DbClient = prisma
  ) {
    return db.userOtpChallenge.create({
      data: {
        id: data.id,
        userId: data.userId,
        purpose: data.purpose,
        otpHash: data.otpHash,
        emailSnapshot: data.emailSnapshot,
        otpLength: data.otpLength,
        maxAttempts: data.maxAttempts,
        expiresAt: data.expiresAt,
        requestIp: data.requestIp ?? null,
      },
    });
  }

  public async findLatestUsableChallenge(
    userId: string,
    purpose: OtpPurpose,
    db: DbClient = prisma
  ) {
    return db.userOtpChallenge.findFirst({
      where: {
        userId,
        purpose,
        consumedAt: null,
        invalidatedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  public async incrementFailedAttemptsAtomic(
    challengeId: string
  ): Promise<number> {
    const updated = await prisma.userOtpChallenge.update({
      where: { id: challengeId },
      data: {
        failedAttempts: { increment: 1 },
      },
      select: { failedAttempts: true },
    });
    return updated.failedAttempts;
  }

  public async consumeChallengeAtomic(
    challengeId: string,
    expectedEmail: string,
    maxAttempts: number,
    now: Date,
    db: DbClient
  ): Promise<boolean> {
    const res = await db.userOtpChallenge.updateMany({
      where: {
        id: challengeId,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
        emailSnapshot: expectedEmail,
        failedAttempts: { lt: maxAttempts },
      },
      data: {
        verifiedAt: now,
        consumedAt: now,
      },
    });
    return res.count === 1;
  }
}

export const otpRepository = new OtpRepository();
