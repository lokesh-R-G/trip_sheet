import { prisma } from '../../shared/database/prisma.js';
import {
  ConcurrencyConflictError,
  DomainValidationError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/index.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { EffectiveAuthorizationContext } from '../authorization/authorization.types.js';
import { SUPER_ADMIN_ROLE_CODE } from '../authorization/permission-catalogue.js';
import {
  AssignRolePermissionsDTO,
  CreateRoleDTO,
  ListRolesQueryDTO,
  UpdateRoleDTO,
} from './role.dto.js';
import { roleRepository, RoleRepository } from './role.repository.js';

export class RoleService {
  constructor(private readonly repo: RoleRepository = roleRepository) {}

  public async listRoles(query: ListRolesQueryDTO) {
    const { roles, total } = await this.repo.findMany(query);
    return {
      roles: roles.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        status: r.status,
        isSystem: r.isSystem,
        version: r.version,
        permissionCount: r._count.rolePermissions,
        assignedUserCount: r._count.userRoles,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  public async getRoleById(id: string) {
    const role = await this.repo.findById(id);
    if (!role) throw new NotFoundError('Role', id);

    return {
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      status: role.status,
      isSystem: role.isSystem,
      version: role.version,
      createdAt: role.createdAt.toISOString(),
      updatedAt: role.updatedAt.toISOString(),
      permissions: role.rolePermissions.map((rp) => ({
        permissionId: rp.permissionId,
        permissionCode: rp.permission.code,
        module: rp.permission.module,
        name: rp.permission.name,
        scopes: rp.scopes.map((s) => s.scope.code),
      })),
      users: role.userRoles.map((ur) => ur.user),
    };
  }

  public async createRole(
    input: CreateRoleDTO,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    if (input.code === SUPER_ADMIN_ROLE_CODE) {
      throw new DomainValidationError('SUPER_ADMIN role code is system-reserved.');
    }

    const audit = new AuditEventBuilder()
      .setEntity('Role', 'PENDING', `${input.code} - ${input.name}`)
      .setAction('ROLE_CREATED')
      .setNewValue({ code: input.code, name: input.name, description: input.description ?? null })
      .setReason(input.reason)
      .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
      .build();

    return this.repo.createRoleWithAudit(
      {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        actorId: actor.userId,
      },
      audit as any
    );
  }

  public async updateRole(
    id: string,
    input: UpdateRoleDTO,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const existing = await this.repo.findById(id);
    if (!existing) throw new NotFoundError('Role', id);

    if (existing.isSystem) {
      throw new DomainValidationError('Protected system roles cannot be modified.');
    }

    const audit = new AuditEventBuilder()
      .setEntity('Role', id, `${existing.code} - ${existing.name}`)
      .setAction('ROLE_UPDATED')
      .setPreviousValue({ name: existing.name, description: existing.description, version: existing.version })
      .setNewValue({
        name: input.name ?? existing.name,
        description: input.description !== undefined ? input.description : existing.description,
        version: existing.version + 1,
      })
      .setReason(input.reason)
      .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
      .build();

    return this.repo.updateRoleOptimistic(
      id,
      input.expectedVersion,
      {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
      actor.userId,
      audit as any
    );
  }

  public async archiveRole(
    id: string,
    expectedVersion: number,
    reason: string,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const existing = await this.repo.findById(id);
    if (!existing) throw new NotFoundError('Role', id);
    if (existing.isSystem) {
      throw new DomainValidationError('Protected system roles cannot be archived.');
    }
    if (existing.status === 'archived') {
      throw new DomainValidationError('Role is already archived.');
    }

    const audit = new AuditEventBuilder()
      .setEntity('Role', id, `${existing.code} - ${existing.name}`)
      .setAction('ROLE_ARCHIVED')
      .setPreviousValue({ status: existing.status, version: existing.version })
      .setNewValue({ status: 'archived', version: existing.version + 1 })
      .setReason(reason)
      .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
      .build();

    const updated = await this.repo.updateRoleOptimistic(
      id,
      expectedVersion,
      { status: 'archived' },
      actor.userId,
      audit as any
    );

    // Invalidate authorization for all users holding this role
    const affectedUserIds = existing.userRoles.map((ur) => ur.user.id);
    if (affectedUserIds.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: affectedUserIds } },
        data: { authVersion: { increment: 1 } },
      });
      authorizationService.invalidateAll();
    }

    return updated;
  }

  public async restoreRole(
    id: string,
    expectedVersion: number,
    reason: string,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const existing = await this.repo.findById(id);
    if (!existing) throw new NotFoundError('Role', id);
    if (existing.status !== 'archived') {
      throw new DomainValidationError('Only archived roles can be restored.');
    }

    const audit = new AuditEventBuilder()
      .setEntity('Role', id, `${existing.code} - ${existing.name}`)
      .setAction('ROLE_RESTORED')
      .setPreviousValue({ status: existing.status, version: existing.version })
      .setNewValue({ status: 'active', version: existing.version + 1 })
      .setReason(reason)
      .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
      .build();

    const updated = await this.repo.updateRoleOptimistic(
      id,
      expectedVersion,
      { status: 'active' },
      actor.userId,
      audit as any
    );

    const affectedUserIds = existing.userRoles.map((ur) => ur.user.id);
    if (affectedUserIds.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: affectedUserIds } },
        data: { authVersion: { increment: 1 } },
      });
      authorizationService.invalidateAll();
    }

    return updated;
  }

  public async assignPermissions(
    roleId: string,
    input: AssignRolePermissionsDTO,
    actor: EffectiveAuthorizationContext,
    ipAddress?: string
  ) {
    const existing = await this.repo.findById(roleId);
    if (!existing) throw new NotFoundError('Role', roleId);

    if (existing.isSystem) {
      throw new DomainValidationError('Protected system role permissions cannot be modified.');
    }

    const allPerms = await this.repo.listAllPermissions();
    const permByCode = new Map(allPerms.map((p) => [p.code, p]));
    const allScopes = await this.repo.listAllAccessScopes();
    const scopeByCode = new Map(allScopes.map((s) => [s.code, s]));

    const actorIsSuperAdmin = actor.roles.some((r) => r.code === SUPER_ADMIN_ROLE_CODE);

    // Validate grants & prevent privilege escalation
    const validatedGrants: Array<{ permissionId: string; permissionCode: string; scopeIds: string[]; scopeCodes: string[] }> = [];
    const seenPerm = new Set<string>();

    for (const g of input.grants) {
      if (seenPerm.has(g.permissionCode)) {
        throw new DomainValidationError(`Duplicate permission grant: ${g.permissionCode}`);
      }
      seenPerm.add(g.permissionCode);

      const perm = permByCode.get(g.permissionCode);
      if (!perm) {
        throw new DomainValidationError(`Unknown or inactive permission: ${g.permissionCode}`);
      }

      // Delegation check: non-SuperAdmin cannot grant permissions/scopes they do not hold
      const actorScopes = actor.permissions[g.permissionCode] || [];
      if (!actorIsSuperAdmin && actorScopes.length === 0) {
        throw new ForbiddenError(
          `Delegation denied: you do not hold permission "${g.permissionCode}".`
        );
      }

      const uniqueScopes = Array.from(new Set(g.scopeCodes));
      const scopeIds: string[] = [];
      for (const sc of uniqueScopes) {
        const scopeRow = scopeByCode.get(sc);
        if (!scopeRow) {
          throw new DomainValidationError(`Unknown access scope: ${sc}`);
        }
        if (sc !== 'NONE' && !perm.supportedScopes.includes(sc)) {
          throw new DomainValidationError(
            `Permission "${g.permissionCode}" does not support scope "${sc}".`
          );
        }
        if (!actorIsSuperAdmin && sc !== 'NONE' && !actorScopes.includes('ALL') && !actorScopes.includes(sc)) {
          throw new ForbiddenError(
            `Delegation denied: cannot grant broader scope "${sc}" for "${g.permissionCode}".`
          );
        }
        scopeIds.push(scopeRow.id);
      }

      validatedGrants.push({
        permissionId: perm.id,
        permissionCode: perm.code,
        scopeIds,
        scopeCodes: uniqueScopes,
      });
    }

    const prevSummary = existing.rolePermissions.map((rp) => ({
      permissionCode: rp.permission.code,
      scopes: rp.scopes.map((s) => s.scope.code),
    }));

    await prisma.$transaction(async (tx) => {
      const updated = await tx.role.updateMany({
        where: { id: roleId, version: input.expectedVersion },
        data: {
          version: input.expectedVersion + 1,
          updatedByUserId: actor.userId,
        },
      });
      if (updated.count === 0) {
        throw new ConcurrencyConflictError(
          'Role permissions were modified by another administrator. Please reload and retry.'
        );
      }

      await tx.rolePermission.deleteMany({ where: { roleId } });

      for (const g of validatedGrants) {
        const rp = await tx.rolePermission.create({
          data: { roleId, permissionId: g.permissionId },
        });
        for (const scopeId of g.scopeIds) {
          await tx.rolePermissionScope.create({
            data: { rolePermissionId: rp.id, scopeId },
          });
        }
      }

      // Bump authVersion for all users holding this role so changes take effect immediately
      const affectedUserIds = existing.userRoles.map((ur) => ur.user.id);
      if (affectedUserIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: affectedUserIds } },
          data: { authVersion: { increment: 1 } },
        });
      }

      const audit = new AuditEventBuilder()
        .setEntity('Role', roleId, `${existing.code} - ${existing.name}`)
        .setAction('ROLE_PERMISSIONS_UPDATED')
        .setPreviousValue({ permissions: prevSummary })
        .setNewValue({
          permissions: validatedGrants.map((g) => ({
            permissionCode: g.permissionCode,
            scopes: g.scopeCodes,
          })),
        })
        .setReason(input.reason)
        .setActor(`${actor.userCode} (${actor.userId})`, ipAddress)
        .build();

      await tx.auditLog.create({ data: audit as any });
    });

    authorizationService.invalidateAll();
    return this.getRoleById(roleId);
  }

  public async listPermissions() {
    return this.repo.listAllPermissions();
  }

  public async listAccessScopes() {
    return this.repo.listAllAccessScopes();
  }
}

export const roleService = new RoleService();
