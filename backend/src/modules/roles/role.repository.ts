import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/database/prisma.js';
import { ConcurrencyConflictError, ConflictError } from '../../shared/errors/index.js';
import { ListRolesQueryDTO } from './role.dto.js';

export class RoleRepository {
  public async findMany(query: ListRolesQueryDTO) {
    const { page, limit, search, status } = query;
    const where: Prisma.RoleWhereInput = {};
    if (status) where.status = status;
    if (search && search.length > 0) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [roles, total] = await prisma.$transaction([
      prisma.role.findMany({
        where,
        include: {
          _count: {
            select: {
              rolePermissions: true,
              userRoles: { where: { isActive: true } },
            },
          },
        },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.role.count({ where }),
    ]);

    return { roles, total };
  }

  public async findById(id: string) {
    return prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
          include: {
            permission: true,
            scopes: {
              include: { scope: true },
            },
          },
        },
        userRoles: {
          where: { isActive: true },
          include: {
            user: {
              select: {
                id: true,
                userCode: true,
                fullName: true,
                email: true,
                status: true,
              },
            },
          },
        },
      },
    });
  }

  public async createRoleWithAudit(
    data: { code: string; name: string; description: string | null; actorId: string },
    auditData: Prisma.AuditLogCreateInput
  ) {
    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.role.create({
          data: {
            code: data.code,
            name: data.name,
            description: data.description,
            status: 'active',
            isSystem: false,
            createdByUserId: data.actorId,
            updatedByUserId: data.actorId,
          },
        });
        await tx.auditLog.create({
          data: { ...auditData, entityId: created.id },
        });
        return created;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('A role with this code already exists.');
      }
      throw err;
    }
  }

  public async updateRoleOptimistic(
    id: string,
    expectedVersion: number,
    updates: Record<string, unknown>,
    actorId: string,
    auditData: Prisma.AuditLogCreateInput
  ) {
    return prisma.$transaction(async (tx) => {
      const res = await tx.role.updateMany({
        where: { id, version: expectedVersion },
        data: {
          ...updates,
          version: expectedVersion + 1,
          updatedByUserId: actorId,
        },
      });
      if (res.count === 0) {
        throw new ConcurrencyConflictError(
          'Role was modified by another administrator. Please reload and retry.'
        );
      }
      const fresh = await tx.role.findUniqueOrThrow({ where: { id } });
      await tx.auditLog.create({ data: auditData });
      return fresh;
    });
  }

  public async listAllPermissions() {
    return prisma.permission.findMany({
      where: { isActive: true },
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }

  public async listAllAccessScopes() {
    return prisma.accessScope.findMany({
      orderBy: { code: 'asc' },
    });
  }
}

export const roleRepository = new RoleRepository();
