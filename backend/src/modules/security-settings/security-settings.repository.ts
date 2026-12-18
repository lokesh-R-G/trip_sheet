import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import { ConcurrencyConflictError } from '../../shared/errors/index.js';
import { CreateAuditLogData } from '../audit/audit.repository.js';

export const GLOBAL_SINGLETON_KEY = 'GLOBAL';

export class SecuritySettingsRepository {
  public async findGlobalPolicy() {
    return prisma.securitySettings.findUnique({
      where: { singletonKey: GLOBAL_SINGLETON_KEY },
      include: {
        updatedBy: {
          select: {
            id: true,
            userCode: true,
            fullName: true,
          },
        },
      },
    });
  }

  public async updateGlobalPolicyOptimistic(
    expectedVersion: number,
    updates: Record<string, unknown>,
    updatedByUserId: string,
    buildAudit: (newVersion: number) => CreateAuditLogData
  ) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.securitySettings.updateMany({
        where: {
          singletonKey: GLOBAL_SINGLETON_KEY,
          version: expectedVersion,
        },
        data: {
          ...updates,
          version: expectedVersion + 1,
          updatedByUserId,
        },
      });

      if (updated.count === 0) {
        throw new ConcurrencyConflictError(
          'Security settings were modified by another administrator. Please reload and retry.'
        );
      }

      const fresh = await tx.securitySettings.findUniqueOrThrow({
        where: { singletonKey: GLOBAL_SINGLETON_KEY },
        include: {
          updatedBy: {
            select: {
              id: true,
              userCode: true,
              fullName: true,
            },
          },
        },
      });

      const auditData = buildAudit(fresh.version);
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

      return fresh;
    });
  }
}

export const securitySettingsRepository = new SecuritySettingsRepository();
