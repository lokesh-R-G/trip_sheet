import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../backend/src/shared/database/prisma.js';
import {
  ACCESS_SCOPE_DEFINITIONS,
  PERMISSION_CATALOGUE,
  SUPER_ADMIN_ROLE_CODE,
} from '../backend/src/modules/authorization/permission-catalogue.js';

export interface RbacSeedReport {
  scopesCreated: number;
  scopesExisting: number;
  permissionsCreated: number;
  permissionsUpdated: number;
  superAdminRoleCreated: boolean;
  superAdminGrantsAdded: number;
  bootstrapAdminAssigned: boolean;
}

/**
 * Idempotently seeds:
 * 1. Registered AccessScopes (ALL, SELF, ASSIGNED_DRIVERS, ASSIGNED_VEHICLES, NONE)
 * 2. Registered Permission Catalogue (preserving existing UUIDs and role grants)
 * 3. Protected SUPER_ADMIN system role with all permissions + ALL scope
 * 4. Assignment of SUPER_ADMIN to bootstrap user `0001` (if `0001` exists)
 */
export async function seedRbacFoundation(
  client: PrismaClient = defaultPrisma
): Promise<RbacSeedReport> {
  const report: RbacSeedReport = {
    scopesCreated: 0,
    scopesExisting: 0,
    permissionsCreated: 0,
    permissionsUpdated: 0,
    superAdminRoleCreated: false,
    superAdminGrantsAdded: 0,
    bootstrapAdminAssigned: false,
  };

  // 1. Seed AccessScopes
  const scopeMap = new Map<string, string>();
  for (const s of ACCESS_SCOPE_DEFINITIONS) {
    const existing = await client.accessScope.findUnique({ where: { code: s.code } });
    if (existing) {
      scopeMap.set(s.code, existing.id);
      report.scopesExisting++;
    } else {
      const created = await client.accessScope.create({
        data: { code: s.code, name: s.name, description: s.description },
      });
      scopeMap.set(s.code, created.id);
      report.scopesCreated++;
    }
  }

  // 2. Seed Permissions (preserve UUIDs and existing grants)
  const permissionMap = new Map<string, string>();
  for (const p of PERMISSION_CATALOGUE) {
    const existing = await client.permission.findUnique({ where: { code: p.code } });
    if (existing) {
      permissionMap.set(p.code, existing.id);
      await client.permission.update({
        where: { id: existing.id },
        data: {
          module: p.module,
          action: p.action,
          name: p.name,
          description: p.description,
          supportedScopes: [...p.supportedScopes],
          isActive: true,
        },
      });
      report.permissionsUpdated++;
    } else {
      const created = await client.permission.create({
        data: {
          code: p.code,
          module: p.module,
          action: p.action,
          name: p.name,
          description: p.description,
          supportedScopes: [...p.supportedScopes],
          isActive: true,
          isSystem: true,
        },
      });
      permissionMap.set(p.code, created.id);
      report.permissionsCreated++;
    }
  }

  // 3. Seed protected SUPER_ADMIN role
  let superRole = await client.role.findUnique({ where: { code: SUPER_ADMIN_ROLE_CODE } });
  if (!superRole) {
    superRole = await client.role.create({
      data: {
        code: SUPER_ADMIN_ROLE_CODE,
        name: 'Super Administrator',
        description: 'Protected system role with full administrative and operational authority.',
        status: 'active',
        isSystem: true,
      },
    });
    report.superAdminRoleCreated = true;
  }

  const allScopeId = scopeMap.get('ALL')!;
  for (const permId of permissionMap.values()) {
    const existingRp = await client.rolePermission.findUnique({
      where: {
        roleId_permissionId: {
          roleId: superRole.id,
          permissionId: permId,
        },
      },
    });

    let rpId: string;
    if (!existingRp) {
      const createdRp = await client.rolePermission.create({
        data: {
          roleId: superRole.id,
          permissionId: permId,
        },
      });
      rpId = createdRp.id;
      report.superAdminGrantsAdded++;
    } else {
      rpId = existingRp.id;
    }

    const existingScope = await client.rolePermissionScope.findUnique({
      where: {
        rolePermissionId_scopeId: {
          rolePermissionId: rpId,
          scopeId: allScopeId,
        },
      },
    });
    if (!existingScope) {
      await client.rolePermissionScope.create({
        data: {
          rolePermissionId: rpId,
          scopeId: allScopeId,
        },
      });
    }
  }

  // 4. Assign SUPER_ADMIN to bootstrap user `0001` (preserving password & existing state)
  const bootstrapUser = await client.user.findUnique({ where: { userCode: '0001' } });
  if (bootstrapUser) {
    const activeAssignment = await client.userRole.findFirst({
      where: {
        userId: bootstrapUser.id,
        roleId: superRole.id,
        isActive: true,
      },
    });
    if (!activeAssignment) {
      await client.$transaction(async (tx) => {
        await tx.userRole.create({
          data: {
            userId: bootstrapUser.id,
            roleId: superRole!.id,
            isActive: true,
            reason: 'Idempotent Phase 5 bootstrap Super Administrator role assignment',
          },
        });
        await tx.user.update({
          where: { id: bootstrapUser.id },
          data: { authVersion: { increment: 1 } },
        });
      });
      report.bootstrapAdminAssigned = true;
    }
  }

  return report;
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/seed-rbac.ts');

if (isDirectExecution) {
  seedRbacFoundation(defaultPrisma)
    .then(async (res) => {
      console.log('RBAC Seed Report:', JSON.stringify(res));
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('RBAC seed failed:', (err as Error).message);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
