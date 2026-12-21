import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import {
  DomainValidationError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/index.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { EffectiveAuthorizationContext } from '../authorization/authorization.types.js';
import { SUPER_ADMIN_ROLE_CODE } from '../authorization/permission-catalogue.js';

export class UserAuthorizationService {
  public async getUserRoles(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new NotFoundError('User', userId);

    const assignments = await prisma.userRole.findMany({
      where: { userId },
      include: {
        role: {
          select: { id: true, code: true, name: true, status: true, isSystem: true },
        },
        assignedBy: { select: { id: true, userCode: true, fullName: true } },
        revokedBy: { select: { id: true, userCode: true, fullName: true } },
      },
      orderBy: [{ isActive: 'desc' }, { assignedAt: 'desc' }],
    });

    return {
      activeRoles: assignments.filter((a) => a.isActive).map((a) => a.role),
      history: assignments.map((a) => ({
        id: a.id,
        role: a.role,
        isActive: a.isActive,
        assignedAt: a.assignedAt.toISOString(),
        assignedBy: a.assignedBy,
        revokedAt: a.revokedAt ? a.revokedAt.toISOString() : null,
        revokedBy: a.revokedBy,
        reason: a.reason,
      })),
    };
  }

  public async setUserRoles(
    targetUserId: string,
    roleIds: string[],
    reason: string,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, userCode: true, fullName: true, status: true, isActivated: true },
    });
    if (!targetUser) throw new NotFoundError('User', targetUserId);

    const uniqueRoleIds = Array.from(new Set(roleIds));
    const actorIsSuperAdmin = actor.roles.some((r) => r.code === SUPER_ADMIN_ROLE_CODE);

    if (targetUserId === actor.userId && !actorIsSuperAdmin) {
      throw new ForbiddenError('Users cannot modify their own role assignments.');
    }

    const requestedRoles = uniqueRoleIds.length
      ? await prisma.role.findMany({
          where: { id: { in: uniqueRoleIds } },
          include: {
            rolePermissions: {
              include: {
                permission: { select: { code: true } },
                scopes: { include: { scope: { select: { code: true } } } },
              },
            },
          },
        })
      : [];

    if (requestedRoles.length !== uniqueRoleIds.length) {
      throw new DomainValidationError('One or more specified roles do not exist.');
    }

    for (const r of requestedRoles) {
      if (r.status !== 'active') {
        throw new DomainValidationError(`Archived role "${r.name}" cannot be assigned.`);
      }
      if (r.code === SUPER_ADMIN_ROLE_CODE && !actorIsSuperAdmin) {
        throw new ForbiddenError('Only a Super Administrator can assign the SUPER_ADMIN role.');
      }
      if (!actorIsSuperAdmin) {
        for (const rp of r.rolePermissions) {
          const actorScopes = actor.permissions[rp.permission.code] || [];
          if (actorScopes.length === 0) {
            throw new ForbiddenError(
              `Delegation denied: role "${r.name}" contains permission "${rp.permission.code}" which you do not hold.`
            );
          }
          for (const s of rp.scopes) {
            if (s.scope.code !== 'NONE' && !actorScopes.includes('ALL') && !actorScopes.includes(s.scope.code as any)) {
              throw new ForbiddenError(
                `Delegation denied: role "${r.name}" grants broader scope "${s.scope.code}" for "${rp.permission.code}".`
              );
            }
          }
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      // Serialize Super Admin checks by locking the SUPER_ADMIN role row
      const superRoles = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT "id" FROM "roles" WHERE "code" = ${SUPER_ADMIN_ROLE_CODE} FOR UPDATE`
      );
      const superRoleId = superRoles[0]?.id;

      const currentActive = await tx.userRole.findMany({
        where: { userId: targetUserId, isActive: true },
        include: { role: { select: { id: true, code: true } } },
      });
      const currentRoleIds = new Set(currentActive.map((a) => a.roleId));
      const nextRoleIds = new Set(uniqueRoleIds);

      const currentlyHasSuper = superRoleId ? currentRoleIds.has(superRoleId) : false;
      const nextHasSuper = superRoleId ? nextRoleIds.has(superRoleId) : false;

      if (currentlyHasSuper && !nextHasSuper) {
        if (!actorIsSuperAdmin) {
          throw new ForbiddenError('Only a Super Administrator can revoke the SUPER_ADMIN role.');
        }
        const remainingSuperCount = await tx.userRole.count({
          where: {
            roleId: superRoleId!,
            isActive: true,
            userId: { not: targetUserId },
            user: { status: 'active', isActivated: true },
          },
        });
        if (remainingSuperCount === 0) {
          throw new DomainValidationError(
            'Cannot remove the SUPER_ADMIN role from the last active Super Administrator.'
          );
        }
      }

      const now = new Date();
      // Revoke removed roles
      const toRevoke = currentActive.filter((a) => !nextRoleIds.has(a.roleId));
      if (toRevoke.length > 0) {
        await tx.userRole.updateMany({
          where: { id: { in: toRevoke.map((a) => a.id) } },
          data: {
            isActive: false,
            revokedByUserId: actor.userId,
            revokedAt: now,
            reason,
          },
        });
      }

      // Add newly assigned roles
      for (const roleId of uniqueRoleIds) {
        if (!currentRoleIds.has(roleId)) {
          await tx.userRole.create({
            data: {
              userId: targetUserId,
              roleId,
              isActive: true,
              assignedByUserId: actor.userId,
              assignedAt: now,
              reason,
            },
          });
        }
      }

      await tx.user.update({
        where: { id: targetUserId },
        data: { authVersion: { increment: 1 } },
      });

      const audit = new AuditEventBuilder()
        .setEntity('User', targetUserId, `${targetUser.userCode} - ${targetUser.fullName}`)
        .setAction('USER_ROLES_UPDATED')
        .setPreviousValue({ roles: currentActive.map((a) => a.role.code) })
        .setNewValue({ roles: requestedRoles.map((r) => r.code) })
        .setReason(reason)
        .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
        .build();

      await tx.auditLog.create({ data: audit as any });
    });

    authorizationService.invalidateUser(targetUserId);
    return this.getUserRoles(targetUserId);
  }

  public async getUserResourceScopes(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new NotFoundError('User', userId);

    const rows = await prisma.userScopeAssignment.findMany({
      where: { userId },
      include: {
        scope: { select: { id: true, code: true, name: true } },
        assignedBy: { select: { id: true, userCode: true, fullName: true } },
      },
      orderBy: [{ isActive: 'desc' }, { assignedAt: 'desc' }],
    });

    return {
      activeAssignments: rows
        .filter((r) => r.isActive)
        .map((r) => ({
          id: r.id,
          scopeCode: r.scope.code,
          resourceType: r.resourceType,
          resourceId: r.resourceId,
          assignedAt: r.assignedAt.toISOString(),
          reason: r.reason,
        })),
      history: rows.map((r) => ({
        id: r.id,
        scopeCode: r.scope.code,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        isActive: r.isActive,
        assignedAt: r.assignedAt.toISOString(),
        assignedBy: r.assignedBy,
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
        reason: r.reason,
      })),
    };
  }

  public async setUserResourceScopes(
    targetUserId: string,
    assignments: Array<{ resourceType: 'driver' | 'vehicle'; resourceId: string }>,
    reason: string,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, userCode: true, fullName: true },
    });
    if (!targetUser) throw new NotFoundError('User', targetUserId);

    const driverScope = await prisma.accessScope.findUniqueOrThrow({
      where: { code: 'ASSIGNED_DRIVERS' },
    });
    const vehicleScope = await prisma.accessScope.findUniqueOrThrow({
      where: { code: 'ASSIGNED_VEHICLES' },
    });

    // Deduplicate & validate resource existence
    const uniqueKeyed = new Map<string, { resourceType: 'driver' | 'vehicle'; resourceId: string; scopeId: string }>();
    for (const a of assignments) {
      const key = `${a.resourceType}:${a.resourceId}`;
      if (uniqueKeyed.has(key)) continue;

      if (a.resourceType === 'driver') {
        const drv = await prisma.driver.findUnique({ where: { id: a.resourceId }, select: { id: true } });
        if (!drv) throw new NotFoundError('Driver', a.resourceId);
        uniqueKeyed.set(key, { ...a, scopeId: driverScope.id });
      } else {
        const veh = await prisma.vehicle.findUnique({ where: { id: a.resourceId }, select: { id: true } });
        if (!veh) throw new NotFoundError('Vehicle', a.resourceId);
        uniqueKeyed.set(key, { ...a, scopeId: vehicleScope.id });
      }
    }

    await prisma.$transaction(async (tx) => {
      const currentActive = await tx.userScopeAssignment.findMany({
        where: { userId: targetUserId, isActive: true },
      });

      const currentKeys = new Map(
        currentActive.map((c) => [`${c.resourceType}:${c.resourceId}`, c])
      );

      const now = new Date();
      const toRevokeIds: string[] = [];
      for (const [k, row] of currentKeys.entries()) {
        if (!uniqueKeyed.has(k)) toRevokeIds.push(row.id);
      }

      if (toRevokeIds.length > 0) {
        await tx.userScopeAssignment.updateMany({
          where: { id: { in: toRevokeIds } },
          data: {
            isActive: false,
            revokedByUserId: actor.userId,
            revokedAt: now,
            reason,
          },
        });
      }

      for (const [k, item] of uniqueKeyed.entries()) {
        if (!currentKeys.has(k)) {
          await tx.userScopeAssignment.create({
            data: {
              userId: targetUserId,
              scopeId: item.scopeId,
              resourceType: item.resourceType,
              resourceId: item.resourceId,
              isActive: true,
              assignedByUserId: actor.userId,
              assignedAt: now,
              reason,
            },
          });
        }
      }

      await tx.user.update({
        where: { id: targetUserId },
        data: { authVersion: { increment: 1 } },
      });

      const audit = new AuditEventBuilder()
        .setEntity('User', targetUserId, `${targetUser.userCode} - ${targetUser.fullName}`)
        .setAction('USER_RESOURCE_SCOPES_UPDATED')
        .setPreviousValue({
          assignments: currentActive.map((c) => `${c.resourceType}:${c.resourceId}`),
        })
        .setNewValue({
          assignments: Array.from(uniqueKeyed.keys()),
        })
        .setReason(reason)
        .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
        .build();

      await tx.auditLog.create({ data: audit as any });
    });

    authorizationService.invalidateUser(targetUserId);
    return this.getUserResourceScopes(targetUserId);
  }
}

export const userAuthorizationService = new UserAuthorizationService();
