import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';

type DbClient = Prisma.TransactionClient | typeof prisma;

export class SessionRepository {
  public async createSession(
    data: {
      userId: string;
      tokenHash: string;
      lastActivityAt: Date;
      expiresAt: Date;
      absoluteExpiresAt: Date;
      ipAddress?: string | null;
      userAgent?: string | null;
    },
    tx: DbClient = prisma
  ) {
    return tx.userSession.create({
      data: {
        userId: data.userId,
        tokenHash: data.tokenHash,
        lastActivityAt: data.lastActivityAt,
        expiresAt: data.expiresAt,
        absoluteExpiresAt: data.absoluteExpiresAt,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent ? data.userAgent.slice(0, 512) : null,
      },
    });
  }

  public async findByTokenHashWithUser(tokenHash: string) {
    return prisma.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            userCode: true,
            fullName: true,
            email: true,
            status: true,
            isActivated: true,
            driverId: true,
            isBootstrapAdmin: true,
            credential: {
              select: {
                mustChangePassword: true,
                passwordHash: true,
                lockedUntil: true,
              },
            },
          },
        },
      },
    });
  }

  public async touchActivity(sessionId: string, lastActivityAt: Date, expiresAt: Date) {
    return prisma.userSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
      },
      data: {
        lastActivityAt,
        expiresAt,
      },
    });
  }

  public async revokeById(
    sessionId: string,
    reason: string,
    revokedAt: Date = new Date(),
    tx: DbClient = prisma
  ) {
    return tx.userSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
      },
      data: {
        revokedAt,
        revocationReason: reason,
      },
    });
  }

  public async revokeByTokenHash(tokenHash: string, reason: string, revokedAt: Date = new Date()) {
    return prisma.userSession.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt,
        revocationReason: reason,
      },
    });
  }

  public async revokeAllForUser(
    userId: string,
    reason: string,
    exceptSessionId?: string,
    revokedAt: Date = new Date(),
    tx: DbClient = prisma
  ) {
    return tx.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: {
        revokedAt,
        revocationReason: reason,
      },
    });
  }

  public async findActiveForUser(userId: string, now: Date, tx: DbClient = prisma) {
    return tx.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  public async findById(sessionId: string) {
    return prisma.userSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          select: {
            id: true,
            userCode: true,
            fullName: true,
            isBootstrapAdmin: true,
          },
        },
      },
    });
  }

  public async findPersonalSessions(userId: string) {
    return prisma.userSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  public async findAdminSessions(params: {
    page: number;
    limit: number;
    search?: string;
    userId?: string;
    state?: 'active' | 'expired' | 'revoked';
    now: Date;
  }) {
    const { page, limit, search, userId, state, now } = params;
    const where: Prisma.UserSessionWhereInput = {};

    if (userId) {
      where.userId = userId;
    }

    if (search && search.trim().length > 0) {
      where.user = {
        OR: [
          { userCode: { contains: search.trim(), mode: 'insensitive' } },
          { fullName: { contains: search.trim(), mode: 'insensitive' } },
        ],
      };
    }

    if (state === 'revoked') {
      where.revokedAt = { not: null };
    } else if (state === 'active') {
      where.revokedAt = null;
      where.expiresAt = { gt: now };
      where.absoluteExpiresAt = { gt: now };
    } else if (state === 'expired') {
      where.revokedAt = null;
      where.OR = [{ expiresAt: { lte: now } }, { absoluteExpiresAt: { lte: now } }];
    }

    const [sessions, total] = await prisma.$transaction([
      prisma.userSession.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              userCode: true,
              fullName: true,
              status: true,
              isBootstrapAdmin: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.userSession.count({ where }),
    ]);

    return { sessions, total };
  }
}

export const sessionRepository = new SessionRepository();
