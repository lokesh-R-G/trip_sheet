import { prisma } from '../../shared/database/prisma.js';

export class AuthorizationRepository {
  public async loadUserAuthorizationState(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        userCode: true,
        status: true,
        isActivated: true,
        driverId: true,
        isBootstrapAdmin: true,
        authVersion: true,
        userRoles: {
          where: {
            isActive: true,
            role: { status: 'active' },
          },
          select: {
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                rolePermissions: {
                  where: {
                    permission: { isActive: true },
                  },
                  select: {
                    permission: {
                      select: {
                        code: true,
                        supportedScopes: true,
                      },
                    },
                    scopes: {
                      select: {
                        scope: {
                          select: { code: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        scopeAssignments: {
          where: { isActive: true },
          select: {
            resourceType: true,
            resourceId: true,
            scope: {
              select: { code: true },
            },
          },
        },
      },
    });
  }
}

export const authorizationRepository = new AuthorizationRepository();
