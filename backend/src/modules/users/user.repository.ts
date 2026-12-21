import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import { ConflictError, DomainValidationError } from '../../shared/errors/index.js';
import { SUPER_ADMIN_ROLE_CODE } from '../authorization/permission-catalogue.js';
import { CreateAuditLogData } from '../audit/audit.repository.js';
import { ListUsersQueryDTO, UserStatus } from './user.dto.js';

const SAFE_USER_INCLUDE = {
  driver: {
    select: {
      id: true,
      driverNumber: true,
      fullName: true,
      status: true,
    },
  },
} satisfies Prisma.UserInclude;

export type UserWithDriver = Prisma.UserGetPayload<{
  include: typeof SAFE_USER_INCLUDE;
}>;

function mapPrismaUniqueError(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target ?? '');
    if (target.includes('user_code')) {
      throw new ConflictError('A user with this User ID already exists.');
    }
    if (target.includes('driver_id')) {
      throw new ConflictError('This driver is already linked to another user account.');
    }
    throw new ConflictError('A unique constraint conflict occurred while saving user.');
  }
  throw err;
}

export class UserRepository {
  public async findMany(query: ListUsersQueryDTO): Promise<{ users: UserWithDriver[]; total: number }> {
    const { page, limit, search, status } = query;
    const where: Prisma.UserWhereInput = {};

    if (status) {
      where.status = status;
    }

    if (search && search.length > 0) {
      where.OR = [
        { userCode: { contains: search, mode: 'insensitive' } },
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        include: SAFE_USER_INCLUDE,
        orderBy: [{ isBootstrapAdmin: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    return { users, total };
  }

  public async findById(id: string): Promise<UserWithDriver | null> {
    return prisma.user.findUnique({
      where: { id },
      include: SAFE_USER_INCLUDE,
    });
  }

  public async findByUserCode(userCode: string): Promise<UserWithDriver | null> {
    return prisma.user.findUnique({
      where: { userCode },
      include: SAFE_USER_INCLUDE,
    });
  }

  public async findByDriverId(driverId: string): Promise<UserWithDriver | null> {
    return prisma.user.findUnique({
      where: { driverId },
      include: SAFE_USER_INCLUDE,
    });
  }

  public async findDriverById(driverId: string) {
    return prisma.driver.findUnique({
      where: { id: driverId },
      select: { id: true, driverNumber: true, fullName: true, status: true },
    });
  }

  public async createWithCredentialAndAudit(
    data: {
      userCode: string;
      fullName: string;
      email: string;
      phone: string | null;
      driverId: string | null;
      createdByUserId: string | null;
    },
    buildAudit: (created: UserWithDriver) => CreateAuditLogData
  ): Promise<UserWithDriver> {
    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            userCode: data.userCode,
            fullName: data.fullName,
            email: data.email,
            phone: data.phone,
            driverId: data.driverId,
            status: 'pending_activation',
            isActivated: false,
            activatedAt: null,
            isBootstrapAdmin: false,
            createdByUserId: data.createdByUserId,
            credential: {
              create: {
                passwordHash: null,
                mustChangePassword: true,
              },
            },
          },
          include: SAFE_USER_INCLUDE,
        });

        const auditData = buildAudit(created);
        await tx.auditLog.create({
          data: {
            entityType: auditData.entityType,
            entityId: auditData.entityId,
            entityLabel: auditData.entityLabel,
            action: auditData.action,
            previousValue: (auditData.previousValue as Prisma.InputJsonValue) ?? undefined,
            newValue: (auditData.newValue as Prisma.InputJsonValue) ?? undefined,
            reason: auditData.reason,
            changedBy: auditData.changedBy,
            ipAddress: auditData.ipAddress,
          },
        });

        return created;
      });
    } catch (err) {
      mapPrismaUniqueError(err);
    }
  }

  public async updateWithAudit(
    id: string,
    updates: {
      fullName?: string;
      email?: string;
      phone?: string | null;
      driverId?: string | null;
    },
    buildAudit: (updated: UserWithDriver) => CreateAuditLogData,
    invalidateOtpsOnEmailChange: boolean = false
  ): Promise<UserWithDriver> {
    try {
      return await prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id },
          data: updates,
          include: SAFE_USER_INCLUDE,
        });

        if (invalidateOtpsOnEmailChange) {
          await tx.userOtpChallenge.updateMany({
            where: {
              userId: id,
              consumedAt: null,
              invalidatedAt: null,
            },
            data: {
              invalidatedAt: new Date(),
              invalidationReason: 'registered_email_changed',
            },
          });
        }

        const auditData = buildAudit(updated);
        await tx.auditLog.create({
          data: {
            entityType: auditData.entityType,
            entityId: auditData.entityId,
            entityLabel: auditData.entityLabel,
            action: auditData.action,
            previousValue: (auditData.previousValue as Prisma.InputJsonValue) ?? undefined,
            newValue: (auditData.newValue as Prisma.InputJsonValue) ?? undefined,
            reason: auditData.reason,
            changedBy: auditData.changedBy,
            ipAddress: auditData.ipAddress,
          },
        });

        return updated;
      });
    } catch (err) {
      mapPrismaUniqueError(err);
    }
  }

  public async updateStatusWithAudit(
    id: string,
    status: UserStatus,
    buildAudit: (updated: UserWithDriver) => CreateAuditLogData,
    revokeActiveSessions: boolean = false
  ): Promise<UserWithDriver> {
    return prisma.$transaction(async (tx) => {
      if (status !== 'active') {
        const superRoles = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT "id" FROM "roles" WHERE "code" = ${SUPER_ADMIN_ROLE_CODE} FOR UPDATE`
        );
        const superRoleId = superRoles[0]?.id;
        if (superRoleId) {
          const targetHasSuper = await tx.userRole.findFirst({
            where: { userId: id, roleId: superRoleId, isActive: true },
            select: { id: true },
          });
          if (targetHasSuper) {
            const remainingSuperCount = await tx.userRole.count({
              where: {
                roleId: superRoleId,
                isActive: true,
                userId: { not: id },
                user: { status: 'active', isActivated: true },
              },
            });
            if (remainingSuperCount === 0) {
              throw new DomainValidationError(
                'Cannot deactivate or suspend the last active Super Administrator.'
              );
            }
          }
        }
      }

      const updated = await tx.user.update({
        where: { id },
        data: {
          status,
          authVersion: { increment: 1 },
        },
        include: SAFE_USER_INCLUDE,
      });

      if (revokeActiveSessions) {
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revocationReason: `account_status_${status}`,
          },
        });
      }

      const auditData = buildAudit(updated);
      await tx.auditLog.create({
        data: {
          entityType: auditData.entityType,
          entityId: auditData.entityId,
          entityLabel: auditData.entityLabel,
          action: auditData.action,
          previousValue: (auditData.previousValue as Prisma.InputJsonValue) ?? undefined,
          newValue: (auditData.newValue as Prisma.InputJsonValue) ?? undefined,
          reason: auditData.reason,
          changedBy: auditData.changedBy,
          ipAddress: auditData.ipAddress,
        },
      });

      return updated;
    });
  }
}

export const userRepository = new UserRepository();
