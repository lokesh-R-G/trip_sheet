import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import { AppError, DomainValidationError } from '../../shared/errors/index.js';
import {
  getOtpHmacSecret,
  OtpPurpose,
} from './otp.config.js';
import { securityPolicyResolver } from '../security-settings/security-policy.resolver.js';
import { otpRepository, OtpRepository } from './otp.repository.js';

export interface IssuedOtpChallenge {
  challengeId: string;
  otp: string;
  expiresAt: Date;
  validityMinutes: number;
}

export class OtpService {
  constructor(private readonly repo: OtpRepository = otpRepository) {}

  public generateNumericOtp(length: number = 6): string {
    const max = Math.pow(10, length);
    return crypto.randomInt(0, max).toString().padStart(length, '0');
  }

  public computeOtpHmac(
    userId: string,
    challengeId: string,
    purpose: OtpPurpose,
    otp: string
  ): string {
    const secret = getOtpHmacSecret();
    const canonical = `${userId}:${challengeId}:${purpose}:${otp}`;
    return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
  }

  public verifyOtpHmac(
    userId: string,
    challengeId: string,
    purpose: OtpPurpose,
    otp: string,
    storedHash: string
  ): boolean {
    const candidateHex = this.computeOtpHmac(userId, challengeId, purpose, otp);
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  }

  public async issueChallenge(
    params: {
      userId: string;
      purpose: OtpPurpose;
      email: string;
      requestIp?: string | null;
      bypassCooldown?: boolean;
      invalidationReason?: string;
      now?: Date;
    },
    db: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<IssuedOtpChallenge> {
    const policy = await securityPolicyResolver.getPolicy();
    const now = params.now ?? new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    // Persisted per-account hourly limit (survives process restarts)
    const recentCount = await this.repo.countRecentChallengesForUser(
      params.userId,
      params.purpose,
      oneHourAgo,
      db
    );
    if (recentCount >= policy.maxOtpPerAccountPerHour) {
      throw new AppError(
        'Too many OTP requests for this account. Please try again later.',
        429,
        'OTP_RATE_LIMIT_EXCEEDED'
      );
    }

    // Persisted resend cooldown
    if (!params.bypassCooldown) {
      const latest = await this.repo.findLatestChallengeForUser(
        params.userId,
        params.purpose,
        db
      );
      if (latest) {
        const elapsedSec = (now.getTime() - latest.createdAt.getTime()) / 1000;
        if (elapsedSec < policy.otpResendCooldownSeconds) {
          throw new AppError(
            `Please wait ${Math.ceil(policy.otpResendCooldownSeconds - elapsedSec)} seconds before requesting another OTP.`,
            429,
            'OTP_RESEND_COOLDOWN'
          );
        }
      }
    }

    await this.repo.invalidateOutstandingChallenges(
      params.userId,
      params.purpose,
      params.invalidationReason || 'superseded_by_new_challenge',
      now,
      db
    );

    const challengeId = crypto.randomUUID();
    const otp = this.generateNumericOtp(policy.otpLength);
    const otpHash = this.computeOtpHmac(params.userId, challengeId, params.purpose, otp);
    const expiresAt = new Date(now.getTime() + policy.otpValidityMinutes * 60 * 1000);

    await this.repo.createChallenge(
      {
        id: challengeId,
        userId: params.userId,
        purpose: params.purpose,
        otpHash,
        emailSnapshot: params.email.toLowerCase(),
        otpLength: policy.otpLength,
        maxAttempts: policy.maxOtpAttempts,
        expiresAt,
        requestIp: params.requestIp ?? null,
      },
      db
    );

    return {
      challengeId,
      otp,
      expiresAt,
      validityMinutes: policy.otpValidityMinutes,
    };
  }

  /**
   * Verifies OTP and prepares atomic consumption inside caller's transaction.
   * Failed attempt increments happen outside caller's tx so they persist even on failure.
   */
  public async verifyChallenge(params: {
    userId: string;
    purpose: OtpPurpose;
    otp: string;
    currentEmail: string;
    now?: Date;
  }): Promise<{ challengeId: string; maxAttempts: number }> {
    const now = params.now ?? new Date();
    const challenge = await this.repo.findLatestUsableChallenge(
      params.userId,
      params.purpose
    );

    if (!challenge) {
      throw new DomainValidationError('No active OTP challenge found. Please request a new OTP.');
    }

    if (challenge.expiresAt <= now) {
      throw new DomainValidationError('OTP has expired. Please request a new OTP.');
    }

    if (challenge.failedAttempts >= challenge.maxAttempts) {
      throw new AppError(
        'Maximum OTP verification attempts exceeded. Please request a new OTP.',
        429,
        'OTP_ATTEMPTS_EXHAUSTED'
      );
    }

    if (challenge.emailSnapshot.toLowerCase() !== params.currentEmail.toLowerCase()) {
      throw new DomainValidationError(
        'OTP is no longer valid because the registered email was updated. Please request a new OTP.'
      );
    }

    if (params.otp.length !== challenge.otpLength) {
      const updatedAttempts = await this.repo.incrementFailedAttemptsAtomic(challenge.id);
      if (updatedAttempts >= challenge.maxAttempts) {
        await this.repo.invalidateOutstandingChallenges(
          params.userId,
          params.purpose,
          'max_attempts_exhausted',
          now
        );
        throw new AppError(
          'Maximum OTP verification attempts exceeded. Please request a new OTP.',
          429,
          'OTP_ATTEMPTS_EXHAUSTED'
        );
      }
      throw new DomainValidationError('Invalid OTP code.');
    }

    const isMatch = this.verifyOtpHmac(
      params.userId,
      challenge.id,
      params.purpose,
      params.otp,
      challenge.otpHash
    );

    if (!isMatch) {
      const updatedAttempts = await this.repo.incrementFailedAttemptsAtomic(challenge.id);
      if (updatedAttempts >= challenge.maxAttempts) {
        await this.repo.invalidateOutstandingChallenges(
          params.userId,
          params.purpose,
          'max_attempts_exhausted',
          now
        );
        throw new AppError(
          'Maximum OTP verification attempts exceeded. Please request a new OTP.',
          429,
          'OTP_ATTEMPTS_EXHAUSTED'
        );
      }
      throw new DomainValidationError('Invalid OTP code.');
    }

    return { challengeId: challenge.id, maxAttempts: challenge.maxAttempts };
  }

  public async consumeInTransaction(
    params: {
      challengeId: string;
      userId: string;
      purpose: OtpPurpose;
      currentEmail: string;
      maxAttempts: number;
      now?: Date;
    },
    tx: Prisma.TransactionClient
  ): Promise<void> {
    const now = params.now ?? new Date();

    const consumed = await this.repo.consumeChallengeAtomic(
      params.challengeId,
      params.currentEmail.toLowerCase(),
      params.maxAttempts,
      now,
      tx
    );

    if (!consumed) {
      throw new DomainValidationError('OTP challenge could not be consumed. Please request a new OTP.');
    }

    await this.repo.invalidateOutstandingChallenges(
      params.userId,
      params.purpose,
      'completed',
      now,
      tx
    );
  }

  public async invalidateAllForEmailChange(
    userId: string,
    tx: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<void> {
    await this.repo.invalidateAllChallengesForUser(userId, 'registered_email_changed', new Date(), tx);
  }
}

export const otpService = new OtpService();
