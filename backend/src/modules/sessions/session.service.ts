import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import {
  DomainValidationError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/index.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { securityPolicyResolver } from '../security-settings/security-policy.resolver.js';
import { sessionRepository, SessionRepository } from './session.repository.js';
import { AuthenticatedUserContext, SessionContext } from './session.types.js';

export type DerivedSessionState = 'active' | 'idle_expired' | 'absolute_expired' | 'revoked';

function deriveSessionState(
  record: {
    revokedAt: Date | null;
    expiresAt: Date;
    absoluteExpiresAt: Date;
  },
  effectiveIdleExpiresAt: Date,
  effectiveAbsoluteExpiresAt: Date,
  now: Date
): DerivedSessionState {
  if (record.revokedAt !== null) return 'revoked';
  if (record.absoluteExpiresAt <= now || effectiveAbsoluteExpiresAt <= now) return 'absolute_expired';
  if (record.expiresAt <= now || effectiveIdleExpiresAt <= now) return 'idle_expired';
  return 'active';
}

export class SessionService {
  constructor(private readonly repo: SessionRepository = sessionRepository) {}

  public generateOpaqueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  public hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  public async createSession(
    params: {
      userId: string;
      ipAddress?: string | null;
      userAgent?: string | null;
      now?: Date;
    },
    tx: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<{ rawToken: string; session: SessionContext; sessionWarningMinutes: number }> {
    const policy = await securityPolicyResolver.getPolicy();
    const now = params.now ?? new Date();
    const rawToken = this.generateOpaqueToken();
    const tokenHash = this.hashToken(rawToken);

    const absoluteExpiresAt = new Date(
      now.getTime() + policy.absoluteLifetimeHours * 60 * 60 * 1000
    );
    const idleExpiresAt = new Date(
      now.getTime() + policy.idleTimeoutMinutes * 60 * 1000
    );
    const expiresAt = idleExpiresAt < absoluteExpiresAt ? idleExpiresAt : absoluteExpiresAt;

    const record = await this.repo.createSession(
      {
        userId: params.userId,
        tokenHash,
        lastActivityAt: now,
        expiresAt,
        absoluteExpiresAt,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
      tx
    );

    return {
      rawToken,
      session: {
        id: record.id,
        userId: record.userId,
        expiresAt: record.expiresAt,
        absoluteExpiresAt: record.absoluteExpiresAt,
        lastActivityAt: record.lastActivityAt,
      },
      sessionWarningMinutes: policy.sessionWarningMinutes,
    };
  }

  public async validateSessionToken(
    rawToken: string | undefined,
    options: { touchActivity?: boolean; now?: Date } = {}
  ): Promise<{ user: AuthenticatedUserContext; session: SessionContext; sessionWarningMinutes: number }> {
    if (!rawToken || rawToken.length < 32) {
      throw new UnauthorizedError('Authentication required.');
    }

    const policy = await securityPolicyResolver.getPolicy();
    const tokenHash = this.hashToken(rawToken);
    const record = await this.repo.findByTokenHashWithUser(tokenHash);
    if (!record) {
      throw new UnauthorizedError('Session is invalid or has expired.');
    }

    const now = options.now ?? new Date();

    if (record.revokedAt !== null) {
      throw new UnauthorizedError('Session has been revoked.');
    }

    // Apply stricter policy reductions immediately without reviving already-expired sessions
    const policyIdleCap = new Date(
      record.lastActivityAt.getTime() + policy.idleTimeoutMinutes * 60 * 1000
    );
    const policyAbsCap = new Date(
      record.createdAt.getTime() + policy.absoluteLifetimeHours * 60 * 60 * 1000
    );
    const effectiveIdleExpiresAt =
      record.expiresAt < policyIdleCap ? record.expiresAt : policyIdleCap;
    const effectiveAbsoluteExpiresAt =
      record.absoluteExpiresAt < policyAbsCap ? record.absoluteExpiresAt : policyAbsCap;

    if (effectiveIdleExpiresAt <= now || effectiveAbsoluteExpiresAt <= now) {
      throw new UnauthorizedError('Session has expired.');
    }

    const { user } = record;
    if (
      user.status !== 'active' ||
      !user.isActivated ||
      !user.credential ||
      !user.credential.passwordHash ||
      (user.credential.lockedUntil && user.credential.lockedUntil > now)
    ) {
      throw new UnauthorizedError('Account is not eligible for authentication.');
    }

    let currentExpiresAt = effectiveIdleExpiresAt;
    let currentLastActivityAt = record.lastActivityAt;

    if (options.touchActivity !== false) {
      const elapsedMs = now.getTime() - record.lastActivityAt.getTime();
      if (elapsedMs >= policy.activityThrottleSeconds * 1000) {
        const candidateIdle = new Date(now.getTime() + policy.idleTimeoutMinutes * 60 * 1000);
        const cappedExpires =
          candidateIdle < effectiveAbsoluteExpiresAt ? candidateIdle : effectiveAbsoluteExpiresAt;
        await this.repo.touchActivity(record.id, now, cappedExpires);
        currentExpiresAt = cappedExpires;
        currentLastActivityAt = now;
      }
    }

    return {
      user: {
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        status: user.status,
        driverId: user.driverId,
        isBootstrapAdmin: user.isBootstrapAdmin,
        mustChangePassword: user.credential.mustChangePassword,
      },
      session: {
        id: record.id,
        userId: record.userId,
        expiresAt: currentExpiresAt,
        absoluteExpiresAt: effectiveAbsoluteExpiresAt,
        lastActivityAt: currentLastActivityAt,
      },
      sessionWarningMinutes: policy.sessionWarningMinutes,
    };
  }

  public async touchMeaningfulActivity(
    sessionId: string,
    currentAbsoluteExpiresAt: Date,
    lastActivityAt: Date,
    now: Date = new Date()
  ): Promise<{ expiresAt: string; absoluteExpiresAt: string; lastActivityAt: string }> {
    const policy = await securityPolicyResolver.getPolicy();
    const elapsedMs = now.getTime() - lastActivityAt.getTime();

    if (elapsedMs < policy.activityThrottleSeconds * 1000) {
      const currentIdle = new Date(lastActivityAt.getTime() + policy.idleTimeoutMinutes * 60 * 1000);
      const capped = currentIdle < currentAbsoluteExpiresAt ? currentIdle : currentAbsoluteExpiresAt;
      return {
        expiresAt: capped.toISOString(),
        absoluteExpiresAt: currentAbsoluteExpiresAt.toISOString(),
        lastActivityAt: lastActivityAt.toISOString(),
      };
    }

    const candidateIdle = new Date(now.getTime() + policy.idleTimeoutMinutes * 60 * 1000);
    const cappedExpires =
      candidateIdle < currentAbsoluteExpiresAt ? candidateIdle : currentAbsoluteExpiresAt;

    await this.repo.touchActivity(sessionId, now, cappedExpires);

    return {
      expiresAt: cappedExpires.toISOString(),
      absoluteExpiresAt: currentAbsoluteExpiresAt.toISOString(),
      lastActivityAt: now.toISOString(),
    };
  }

  public async listPersonalSessions(userId: string, currentSessionId: string) {
    const policy = await securityPolicyResolver.getPolicy();
    const now = new Date();
    const rows = await this.repo.findPersonalSessions(userId);

    return rows.map((r) => {
      const policyIdleCap = new Date(r.lastActivityAt.getTime() + policy.idleTimeoutMinutes * 60 * 1000);
      const policyAbsCap = new Date(r.createdAt.getTime() + policy.absoluteLifetimeHours * 60 * 60 * 1000);
      const effIdle = r.expiresAt < policyIdleCap ? r.expiresAt : policyIdleCap;
      const effAbs = r.absoluteExpiresAt < policyAbsCap ? r.absoluteExpiresAt : policyAbsCap;

      return {
        id: r.id,
        isCurrent: r.id === currentSessionId,
        state: deriveSessionState(r, effIdle, effAbs, now),
        createdAt: r.createdAt.toISOString(),
        lastActivityAt: r.lastActivityAt.toISOString(),
        expiresAt: effIdle.toISOString(),
        absoluteExpiresAt: effAbs.toISOString(),
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
        revocationReason: r.revocationReason,
        ipAddress: r.ipAddress,
        userAgent: r.userAgent,
      };
    });
  }

  public async revokePersonalSession(
    userId: string,
    targetSessionId: string,
    userCode: string,
    ipAddress?: string
  ): Promise<void> {
    const target = await this.repo.findById(targetSessionId);
    if (!target) {
      throw new NotFoundError('Session', targetSessionId);
    }
    if (target.userId !== userId) {
      throw new ForbiddenError('You can only revoke your own sessions.');
    }

    await this.repo.revokeById(targetSessionId, 'user_self_revoked');
    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('UserSession', targetSessionId, `${userCode} session`)
        .setAction('SESSION_SELF_REVOKED')
        .setActor(`${userCode} (${userId})`, ipAddress)
        .build() as any,
    });
  }

  public async revokeOtherPersonalSessions(
    userId: string,
    currentSessionId: string,
    userCode: string,
    ipAddress?: string
  ): Promise<number> {
    const res = await this.repo.revokeAllForUser(
      userId,
      'user_revoked_other_sessions',
      currentSessionId
    );
    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('User', userId, userCode)
        .setAction('OTHER_SESSIONS_REVOKED')
        .setNewValue({ revokedCount: res.count, keptSessionId: currentSessionId })
        .setActor(`${userCode} (${userId})`, ipAddress)
        .build() as any,
    });
    return res.count;
  }

  public async listAdminSessions(params: {
    page: number;
    limit: number;
    search?: string;
    userId?: string;
    state?: 'active' | 'expired' | 'revoked';
  }) {
    const policy = await securityPolicyResolver.getPolicy();
    const now = new Date();
    const { sessions, total } = await this.repo.findAdminSessions({ ...params, now });

    return {
      sessions: sessions.map((r) => {
        const policyIdleCap = new Date(r.lastActivityAt.getTime() + policy.idleTimeoutMinutes * 60 * 1000);
        const policyAbsCap = new Date(r.createdAt.getTime() + policy.absoluteLifetimeHours * 60 * 60 * 1000);
        const effIdle = r.expiresAt < policyIdleCap ? r.expiresAt : policyIdleCap;
        const effAbs = r.absoluteExpiresAt < policyAbsCap ? r.absoluteExpiresAt : policyAbsCap;

        return {
          id: r.id,
          userId: r.userId,
          user: r.user,
          state: deriveSessionState(r, effIdle, effAbs, now),
          createdAt: r.createdAt.toISOString(),
          lastActivityAt: r.lastActivityAt.toISOString(),
          expiresAt: effIdle.toISOString(),
          absoluteExpiresAt: effAbs.toISOString(),
          revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
          revocationReason: r.revocationReason,
          ipAddress: r.ipAddress,
          userAgent: r.userAgent,
        };
      }),
      total,
      page: params.page,
      limit: params.limit,
    };
  }

  public async adminRevokeSession(
    sessionId: string,
    reason: string,
    actor: AuthenticatedUserContext,
    currentSessionId: string,
    ipAddress?: string
  ): Promise<void> {
    if (!reason || reason.trim().length < 3) {
      throw new DomainValidationError('A revocation reason of at least 3 characters is required.');
    }

    const target = await this.repo.findById(sessionId);
    if (!target) {
      throw new NotFoundError('Session', sessionId);
    }

    if (target.user.isBootstrapAdmin && sessionId === currentSessionId) {
      throw new DomainValidationError(
        'Cannot administratively revoke your own active bootstrap administrator session here. Use Logout instead.'
      );
    }

    await this.repo.revokeById(sessionId, `admin_revoked: ${reason.trim()}`);
    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('UserSession', sessionId, `${target.user.userCode} session`)
        .setAction('ADMIN_SESSION_REVOKED')
        .setNewValue({ targetUserId: target.userId, targetUserCode: target.user.userCode })
        .setReason(reason.trim())
        .setActor(`${actor.userCode} (${actor.id})`, ipAddress)
        .build() as any,
    });
  }

  public async adminRevokeAllUserSessions(
    targetUserId: string,
    reason: string,
    actor: AuthenticatedUserContext,
    currentSessionId: string,
    ipAddress?: string
  ): Promise<number> {
    if (!reason || reason.trim().length < 3) {
      throw new DomainValidationError('A revocation reason of at least 3 characters is required.');
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, userCode: true, isBootstrapAdmin: true },
    });
    if (!targetUser) {
      throw new NotFoundError('User', targetUserId);
    }

    // Protect bootstrap admin from accidental self-lockout during bulk revocation
    const exceptId = targetUser.isBootstrapAdmin && targetUser.id === actor.id ? currentSessionId : undefined;
    const res = await this.repo.revokeAllForUser(
      targetUserId,
      `admin_revoked_all: ${reason.trim()}`,
      exceptId
    );

    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('User', targetUserId, targetUser.userCode)
        .setAction('ADMIN_ALL_SESSIONS_REVOKED')
        .setNewValue({ revokedCount: res.count, preservedCurrentBootstrapSession: Boolean(exceptId) })
        .setReason(reason.trim())
        .setActor(`${actor.userCode} (${actor.id})`, ipAddress)
        .build() as any,
    });

    return res.count;
  }

  public async revokeSessionByToken(rawToken: string, reason: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    await this.repo.revokeByTokenHash(tokenHash, reason);
  }

  public async revokeSessionById(
    sessionId: string,
    reason: string,
    tx: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<void> {
    await this.repo.revokeById(sessionId, reason, new Date(), tx);
  }

  public async revokeAllUserSessions(
    userId: string,
    reason: string,
    exceptSessionId?: string,
    tx: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<void> {
    await this.repo.revokeAllForUser(userId, reason, exceptSessionId, new Date(), tx);
  }
}

export const sessionService = new SessionService();
