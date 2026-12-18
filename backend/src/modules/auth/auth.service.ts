import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import {
  AppError,
  ConcurrencyConflictError,
  DomainValidationError,
  UnauthorizedError,
} from '../../shared/errors/index.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { emailService, EmailService } from '../email/email.service.js';
import { otpService, OtpService } from '../otp/otp.service.js';
import { securityPolicyResolver } from '../security-settings/security-policy.resolver.js';
import { sessionRepository } from '../sessions/session.repository.js';
import { sessionService, SessionService } from '../sessions/session.service.js';
import {
  ActivationCompleteDTO,
  ChangePasswordDTO,
  LoginDTO,
  ResetPasswordCompleteDTO,
} from './auth.dto.js';
import { authRepository, AuthRepository } from './auth.repository.js';
import { passwordService, PasswordService } from './password.service.js';
import { loginRateLimiter, LoginRateLimiter } from './rate-limit.service.js';

const GENERIC_INVALID_CREDENTIAL_MSG = 'Invalid User ID or password.';

export interface AuthSessionResult {
  rawToken: string;
  user: {
    id: string;
    userCode: string;
    fullName: string;
    email: string;
    driverId: string | null;
    isBootstrapAdmin: boolean;
  };
  mustChangePassword: boolean;
  session: {
    expiresAt: string;
    absoluteExpiresAt: string;
  };
  sessionWarningMinutes: number;
}

export class AuthService {
  constructor(
    private readonly repo: AuthRepository = authRepository,
    private readonly sessions: SessionService = sessionService,
    private readonly passwords: PasswordService = passwordService,
    private readonly rateLimiter: LoginRateLimiter = loginRateLimiter,
    private readonly otps: OtpService = otpService,
    private readonly emails: EmailService = emailService
  ) {}

  public async login(
    input: LoginDTO,
    meta: { ipAddress: string; userAgent?: string; now?: Date }
  ): Promise<AuthSessionResult> {
    const policy = await securityPolicyResolver.getPolicy();
    const now = meta.now ?? new Date();
    const rateWindowMs = policy.rateLimitWindowMinutes * 60 * 1000;

    // Enforce bounded per-IP and per-UserID request rates
    this.rateLimiter.checkAndRecord(
      `ip:${meta.ipAddress}`,
      policy.rateLimitMaxPerIp,
      rateWindowMs,
      now.getTime()
    );
    this.rateLimiter.checkAndRecord(
      `user:${input.userCode}`,
      policy.rateLimitMaxPerUser,
      rateWindowMs,
      now.getTime()
    );

    const user = await this.repo.findUserForAuthByCode(input.userCode);

    if (
      !user ||
      user.status !== 'active' ||
      !user.isActivated ||
      !user.credential ||
      !user.credential.passwordHash
    ) {
      await this.passwords.performDummyVerify(input.password);
      throw new UnauthorizedError(GENERIC_INVALID_CREDENTIAL_MSG);
    }

    if (user.credential.lockedUntil && user.credential.lockedUntil > now) {
      await this.passwords.performDummyVerify(input.password);
      throw new UnauthorizedError(GENERIC_INVALID_CREDENTIAL_MSG);
    }

    const observedPasswordUpdatedAt = user.credential.passwordUpdatedAt;
    const isPasswordValid = await this.passwords.verifyPassword(
      input.password,
      user.credential.passwordHash
    );

    if (!isPasswordValid) {
      const attemptState = await this.repo.recordFailedAttemptAtomic(
        user.id,
        policy.maxFailedLoginAttempts,
        policy.lockoutDurationMinutes,
        now
      );

      // Avoid unbounded audit growth during repeated abusive attempts
      if (attemptState.failedLoginAttempts <= policy.maxFailedLoginAttempts) {
        const auditData = new AuditEventBuilder()
          .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
          .setAction(attemptState.newlyLocked ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED')
          .setNewValue({
            failedLoginAttempts: attemptState.failedLoginAttempts,
            lockedUntil: attemptState.lockedUntil?.toISOString() ?? null,
          })
          .setActor(`${user.userCode} (${user.id})`, meta.ipAddress)
          .build();

        await prisma.auditLog.create({ data: auditData as any });
      }

      throw new UnauthorizedError(GENERIC_INVALID_CREDENTIAL_MSG);
    }

    // Atomic login finalization, concurrent session limit check & session creation
    let sessionLimitExceeded = false;
    const txResult = await prisma.$transaction(async (tx) => {
      // Lock credential row to serialize concurrent logins for the same user
      const lockedCreds = await tx.$queryRaw<Array<{ password_updated_at: Date | null }>>(
        Prisma.sql`SELECT "password_updated_at" FROM "user_credentials" WHERE "user_id" = ${user.id}::uuid FOR UPDATE`
      );
      const freshTs = lockedCreds[0]?.password_updated_at?.getTime() ?? null;
      const observedTs = observedPasswordUpdatedAt?.getTime() ?? null;
      if (freshTs !== observedTs) {
        throw new UnauthorizedError(GENERIC_INVALID_CREDENTIAL_MSG);
      }

      // Enforce concurrent session limit atomically
      const activeSessions = await sessionRepository.findActiveForUser(user.id, now, tx);
      if (activeSessions.length >= policy.maxConcurrentSessions) {
        if (policy.concurrentSessionPolicy === 'evict_oldest') {
          const toEvict = activeSessions.slice(
            0,
            activeSessions.length - policy.maxConcurrentSessions + 1
          );
          for (const oldSess of toEvict) {
            await sessionRepository.revokeById(oldSess.id, 'concurrent_session_evicted', now, tx);
          }
        } else {
          sessionLimitExceeded = true;
          return null;
        }
      }

      await this.repo.resetLockoutAndRecordLogin(user.id, now, tx);

      const createdSession = await this.sessions.createSession(
        {
          userId: user.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          now,
        },
        tx
      );

      const auditData = new AuditEventBuilder()
        .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
        .setAction('AUTH_LOGIN_SUCCEEDED')
        .setNewValue({
          sessionId: createdSession.session.id,
          mustChangePassword: user.credential!.mustChangePassword,
        })
        .setActor(`${user.userCode} (${user.id})`, meta.ipAddress)
        .build();

      await tx.auditLog.create({ data: auditData as any });

      return createdSession;
    });

    if (sessionLimitExceeded || !txResult) {
      await prisma.auditLog.create({
        data: new AuditEventBuilder()
          .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
          .setAction('AUTH_SESSION_LIMIT_REACHED')
          .setNewValue({ maxConcurrentSessions: policy.maxConcurrentSessions })
          .setActor(`${user.userCode} (${user.id})`, meta.ipAddress)
          .build() as any,
      });
      throw new AppError(
        `Maximum concurrent sessions (${policy.maxConcurrentSessions}) reached. Please sign out of an existing session and try again.`,
        409,
        'SESSION_LIMIT_REACHED'
      );
    }

    const { rawToken, session, sessionWarningMinutes } = txResult;

    return {
      rawToken,
      user: {
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        driverId: user.driverId,
        isBootstrapAdmin: user.isBootstrapAdmin,
      },
      mustChangePassword: user.credential.mustChangePassword,
      session: {
        expiresAt: session.expiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
      },
      sessionWarningMinutes,
    };
  }

  public async changePassword(
    userId: string,
    currentSessionId: string,
    input: ChangePasswordDTO,
    meta: { ipAddress: string; userAgent?: string; now?: Date }
  ): Promise<AuthSessionResult> {
    const now = meta.now ?? new Date();
    const user = await this.repo.findUserForPasswordChange(userId);
    if (!user || !user.credential || !user.credential.passwordHash) {
      throw new UnauthorizedError('Authentication required.');
    }

    const isCurrentValid = await this.passwords.verifyPassword(
      input.currentPassword,
      user.credential.passwordHash
    );
    if (!isCurrentValid) {
      throw new UnauthorizedError('Current password is incorrect.');
    }

    const policy = await securityPolicyResolver.getPolicy();
    if (policy.prohibitPasswordReuse) {
      const isSameAsCurrent = await this.passwords.verifyPassword(
        input.newPassword,
        user.credential.passwordHash
      );
      if (isSameAsCurrent) {
        throw new DomainValidationError(
          'New password must be different from your current password.'
        );
      }
    }

    this.passwords.validateNewPasswordPolicy(input.newPassword, user.userCode, {
      minLength: policy.minPasswordLength,
      rejectCommonPasswords: policy.rejectCommonPasswords,
    });

    const newHash = await this.passwords.hashPassword(input.newPassword);
    const prevUpdatedAt = user.credential.passwordUpdatedAt;

    const { rawToken, session, sessionWarningMinutes } = await prisma.$transaction(async (tx) => {
      // Optimistic concurrency guard on passwordUpdatedAt
      const updated = await tx.userCredential.updateMany({
        where: {
          userId: user.id,
          passwordUpdatedAt: prevUpdatedAt,
        },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
          passwordUpdatedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      if (updated.count === 0) {
        throw new ConcurrencyConflictError(
          'Password was modified by another request. Please re-authenticate and retry.'
        );
      }

      // Revoke all existing sessions (including the current/restricted one)
      await this.sessions.revokeAllUserSessions(
        user.id,
        'password_changed',
        undefined,
        tx
      );

      // Issue a fresh normal session
      const rotated = await this.sessions.createSession(
        {
          userId: user.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          now,
        },
        tx
      );

      const auditData = new AuditEventBuilder()
        .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
        .setAction('AUTH_PASSWORD_CHANGED')
        .setPreviousValue({
          mustChangePassword: user.credential!.mustChangePassword,
          revokedSessionId: currentSessionId,
        })
        .setNewValue({
          mustChangePassword: false,
          newSessionId: rotated.session.id,
        })
        .setActor(`${user.userCode} (${user.id})`, meta.ipAddress)
        .build();

      await tx.auditLog.create({ data: auditData as any });

      return rotated;
    });

    return {
      rawToken,
      user: {
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        driverId: user.driverId,
        isBootstrapAdmin: user.isBootstrapAdmin,
      },
      mustChangePassword: false,
      session: {
        expiresAt: session.expiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
      },
      sessionWarningMinutes,
    };
  }

  public async logout(
    rawToken: string | undefined,
    meta: { userId?: string; userCode?: string; fullName?: string; ipAddress?: string }
  ): Promise<void> {
    if (!rawToken) {
      return;
    }

    await this.sessions.revokeSessionByToken(rawToken, 'user_logout');

    if (meta.userId && meta.userCode) {
      const auditData = new AuditEventBuilder()
        .setEntity('User', meta.userId, `${meta.userCode} - ${meta.fullName || ''}`)
        .setAction('AUTH_LOGOUT')
        .setActor(`${meta.userCode} (${meta.userId})`, meta.ipAddress)
        .build();

      await prisma.auditLog.create({ data: auditData as any });
    }
  }

  public async requestActivationOtp(
    userCode: string,
    ipAddress: string
  ): Promise<{ accepted: boolean; message: string }> {
    const policy = await securityPolicyResolver.getPolicy();
    this.rateLimiter.checkAndRecord(
      `otp:act:ip:${ipAddress}`,
      policy.maxOtpPerIpPerHour,
      60 * 60 * 1000
    );

    const genericMsg =
      'If this account is pending activation, an activation OTP will be sent to its registered email address.';

    const user = await this.repo.findUserForAuthByCode(userCode);
    if (
      !user ||
      user.isBootstrapAdmin ||
      user.status !== 'pending_activation' ||
      user.isActivated
    ) {
      return { accepted: true, message: genericMsg };
    }

    const issued = await this.otps.issueChallenge({
      userId: user.id,
      purpose: 'account_activation',
      email: user.email,
      requestIp: ipAddress,
    });

    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
        .setAction('OTP_ACTIVATION_ISSUED')
        .setNewValue({ challengeId: issued.challengeId, recipientEmail: user.email })
        .setActor('SELF_SERVICE_ACTIVATION', ipAddress)
        .build() as any,
    });

    await this.emails.sendActivationOtpEmail({
      userId: user.id,
      challengeId: issued.challengeId,
      recipientEmail: user.email,
      fullName: user.fullName,
      userCode: user.userCode,
      otp: issued.otp,
      validityMinutes: issued.validityMinutes,
    });

    return { accepted: true, message: genericMsg };
  }

  public async completeAccountActivation(
    input: ActivationCompleteDTO,
    ipAddress: string
  ): Promise<{ activated: boolean; userCode: string }> {
    const policy = await securityPolicyResolver.getPolicy();
    this.rateLimiter.checkAndRecord(
      `otp:act:verify:ip:${ipAddress}`,
      policy.maxOtpPerIpPerHour,
      60 * 60 * 1000
    );

    const user = await this.repo.findUserForAuthByCode(input.userCode);
    if (
      !user ||
      user.isBootstrapAdmin ||
      user.status !== 'pending_activation' ||
      user.isActivated
    ) {
      throw new DomainValidationError('Account is not eligible for activation.');
    }

    const { challengeId, maxAttempts } = await this.otps.verifyChallenge({
      userId: user.id,
      purpose: 'account_activation',
      otp: input.otp,
      currentEmail: user.email,
    });

    this.passwords.validateNewPasswordPolicy(input.newPassword, user.userCode, {
      minLength: policy.minPasswordLength,
      rejectCommonPasswords: policy.rejectCommonPasswords,
    });
    const passwordHash = await this.passwords.hashPassword(input.newPassword);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await this.otps.consumeInTransaction(
        {
          challengeId,
          userId: user.id,
          purpose: 'account_activation',
          currentEmail: user.email,
          maxAttempts,
          now,
        },
        tx
      );

      const userUpdated = await tx.user.updateMany({
        where: {
          id: user.id,
          status: 'pending_activation',
          isActivated: false,
        },
        data: {
          status: 'active',
          isActivated: true,
          activatedAt: now,
        },
      });
      if (userUpdated.count === 0) {
        throw new ConcurrencyConflictError('Account activation state changed concurrently.');
      }

      await tx.userCredential.upsert({
        where: { userId: user.id },
        update: {
          passwordHash,
          mustChangePassword: false,
          passwordUpdatedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        create: {
          userId: user.id,
          passwordHash,
          mustChangePassword: false,
          passwordUpdatedAt: now,
        },
      });

      await tx.auditLog.create({
        data: new AuditEventBuilder()
          .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
          .setAction('AUTH_ACCOUNT_ACTIVATED')
          .setPreviousValue({ status: 'pending_activation', isActivated: false })
          .setNewValue({ status: 'active', isActivated: true, challengeId })
          .setActor(`${user.userCode} (${user.id})`, ipAddress)
          .build() as any,
      });
    });

    return { activated: true, userCode: user.userCode };
  }

  public async forgotPassword(
    userCode: string,
    ipAddress: string
  ): Promise<{ accepted: boolean; message: string }> {
    const policy = await securityPolicyResolver.getPolicy();
    this.rateLimiter.checkAndRecord(
      `otp:reset:ip:${ipAddress}`,
      policy.maxOtpPerIpPerHour,
      60 * 60 * 1000
    );

    const genericMsg =
      'If this account is eligible for password recovery, recovery instructions will be sent to its registered email address.';

    const user = await this.repo.findUserForAuthByCode(userCode);
    if (!user) {
      return { accepted: true, message: genericMsg };
    }

    if (user.isBootstrapAdmin) {
      await prisma.auditLog.create({
        data: new AuditEventBuilder()
          .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
          .setAction('AUTH_RECOVERY_BLOCKED_BOOTSTRAP')
          .setActor('UNAUTHENTICATED_REQUEST', ipAddress)
          .build() as any,
      });
      return { accepted: true, message: genericMsg };
    }

    if (user.status !== 'active' || !user.isActivated) {
      return { accepted: true, message: genericMsg };
    }

    const issued = await this.otps.issueChallenge({
      userId: user.id,
      purpose: 'password_reset',
      email: user.email,
      requestIp: ipAddress,
    });

    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
        .setAction('OTP_RECOVERY_ISSUED')
        .setNewValue({ challengeId: issued.challengeId, recipientEmail: user.email })
        .setActor('UNAUTHENTICATED_RECOVERY_REQUEST', ipAddress)
        .build() as any,
    });

    await this.emails.sendPasswordRecoveryOtpEmail({
      userId: user.id,
      challengeId: issued.challengeId,
      recipientEmail: user.email,
      fullName: user.fullName,
      userCode: user.userCode,
      otp: issued.otp,
      validityMinutes: issued.validityMinutes,
    });

    return { accepted: true, message: genericMsg };
  }

  public async completePasswordReset(
    input: ResetPasswordCompleteDTO,
    ipAddress: string
  ): Promise<{ reset: boolean; userCode: string }> {
    const policy = await securityPolicyResolver.getPolicy();
    this.rateLimiter.checkAndRecord(
      `otp:reset:verify:ip:${ipAddress}`,
      policy.maxOtpPerIpPerHour,
      60 * 60 * 1000
    );

    const user = await this.repo.findUserForAuthByCode(input.userCode);
    if (!user || user.isBootstrapAdmin || user.status !== 'active' || !user.isActivated) {
      throw new DomainValidationError('Account is not eligible for password recovery.');
    }

    const { challengeId, maxAttempts } = await this.otps.verifyChallenge({
      userId: user.id,
      purpose: 'password_reset',
      otp: input.otp,
      currentEmail: user.email,
    });

    this.passwords.validateNewPasswordPolicy(input.newPassword, user.userCode, {
      minLength: policy.minPasswordLength,
      rejectCommonPasswords: policy.rejectCommonPasswords,
    });
    const newHash = await this.passwords.hashPassword(input.newPassword);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await this.otps.consumeInTransaction(
        {
          challengeId,
          userId: user.id,
          purpose: 'password_reset',
          currentEmail: user.email,
          maxAttempts,
          now,
        },
        tx
      );

      await tx.userCredential.update({
        where: { userId: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
          passwordUpdatedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      await this.sessions.revokeAllUserSessions(user.id, 'password_reset', undefined, tx);

      await tx.auditLog.create({
        data: new AuditEventBuilder()
          .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
          .setAction('AUTH_PASSWORD_RESET_COMPLETED')
          .setNewValue({ challengeId, sessionsRevoked: true })
          .setActor(`${user.userCode} (${user.id})`, ipAddress)
          .build() as any,
      });
    });

    return { reset: true, userCode: user.userCode };
  }
}

export const authService = new AuthService();
