import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { loginRateLimiter } from '../auth/rate-limit.service.js';
import { seedSecuritySettings } from '../../../../scripts/seed-security-settings.js';
import { seedRbacFoundation } from '../../../../scripts/seed-rbac.js';
import { SUPER_ADMIN_ROLE_CODE } from './permission-catalogue.js';

function extractCookie(res: request.Response, name: string): string {
  const headers: string[] = Array.isArray(res.headers['set-cookie'])
    ? res.headers['set-cookie']
    : res.headers['set-cookie']
      ? [res.headers['set-cookie']]
      : [];
  for (const h of headers) {
    const [pair] = h.split(';');
    const [k, ...rest] = pair.split('=');
    if (k.trim() === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function loginAs(userCode: string, password: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ userCode, password });
  expect(res.status).toBe(200);
  const sid = extractCookie(res, 'ts_session');
  const csrf = extractCookie(res, 'ts_csrf');
  return { cookie: `ts_session=${encodeURIComponent(sid)}; ts_csrf=${csrf}`, csrf };
}

describe('Phase 5: RBAC, Permissions & Resource Access Scopes', () => {
  const suffix = Date.now().toString().slice(-5);
  const superAdminCode = `95${suffix}`;
  const delegatedAdminCode = `85${suffix}`;
  const operatorCode = `75${suffix}`;

  const createdUserIds: string[] = [];
  const createdRoleIds: string[] = [];

  let superAdminId: string;
  let delegatedAdminId: string;
  let operatorId: string;
  let superRoleId: string;
  let superSession: { cookie: string; csrf: string };
  let delegatedSession: { cookie: string; csrf: string };
  let operatorSession: { cookie: string; csrf: string };

  beforeAll(async () => {
    await seedSecuritySettings(prisma);
    await seedRbacFoundation(prisma);

    const superRole = await prisma.role.findUniqueOrThrow({
      where: { code: SUPER_ADMIN_ROLE_CODE },
    });
    superRoleId = superRole.id;

    const hash = await bcrypt.hash('Phase5Pass!2026', 10);

    const createTestUser = async (userCode: string, fullName: string, email: string) => {
      const u = await prisma.user.create({
        data: {
          userCode,
          fullName,
          email,
          status: 'active',
          isActivated: true,
          activatedAt: new Date(),
          credential: {
            create: {
              passwordHash: hash,
              mustChangePassword: false,
            },
          },
        },
      });
      createdUserIds.push(u.id);
      return u;
    };

    const sa = await createTestUser(superAdminCode, 'Phase5 Super Admin', 'p5-sa@tripsheet.local');
    const da = await createTestUser(delegatedAdminCode, 'Phase5 Delegated Admin', 'p5-da@tripsheet.local');
    const op = await createTestUser(operatorCode, 'Phase5 Operator', 'p5-op@tripsheet.local');

    superAdminId = sa.id;
    delegatedAdminId = da.id;
    operatorId = op.id;

    // Grant SUPER_ADMIN to test super admin
    await prisma.userRole.create({
      data: {
        userId: superAdminId,
        roleId: superRoleId,
        isActive: true,
        reason: 'Phase 5 test fixture',
      },
    });

    // Create a delegated IAM role (can read/create roles and assign roles, but NOT trips.create)
    const delRole = await prisma.role.create({
      data: {
        code: `DELEGATED_IAM_${suffix}`,
        name: 'Delegated IAM',
        status: 'active',
        isSystem: false,
      },
    });
    createdRoleIds.push(delRole.id);

    const allScope = await prisma.accessScope.findUniqueOrThrow({ where: { code: 'ALL' } });
    const iamPerms = await prisma.permission.findMany({
      where: {
        code: {
          in: [
            'iam.roles.read',
            'iam.roles.assign_permissions',
            'iam.users.read',
            'iam.users.assign_roles',
          ],
        },
      },
    });
    for (const p of iamPerms) {
      const rp = await prisma.rolePermission.create({
        data: { roleId: delRole.id, permissionId: p.id },
      });
      await prisma.rolePermissionScope.create({
        data: { rolePermissionId: rp.id, scopeId: allScope.id },
      });
    }

    await prisma.userRole.create({
      data: {
        userId: delegatedAdminId,
        roleId: delRole.id,
        isActive: true,
        reason: 'Phase 5 delegated fixture',
      },
    });

    superSession = await loginAs(superAdminCode, 'Phase5Pass!2026');
    delegatedSession = await loginAs(delegatedAdminCode, 'Phase5Pass!2026');
    operatorSession = await loginAs(operatorCode, 'Phase5Pass!2026');
  }, 30000);

  beforeEach(() => {
    loginRateLimiter.clearAll();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.userScopeAssignment.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdRoleIds.length > 0) {
      await prisma.role.deleteMany({ where: { id: { in: createdRoleIds } } });
    }
  });

  it('seedRbacFoundation is idempotent and preserves existing permission UUIDs', async () => {
    const before = await prisma.permission.findUniqueOrThrow({ where: { code: 'trips.read' } });
    const report = await seedRbacFoundation(prisma);
    const after = await prisma.permission.findUniqueOrThrow({ where: { code: 'trips.read' } });
    expect(after.id).toBe(before.id);
    expect(report.permissionsCreated).toBe(0);
    expect(report.scopesCreated).toBe(0);
  });

  it('supports multi-role union while preserving per-permission scope isolation', async () => {
    // Role A: trips.read -> ALL
    const rA = await request(app)
      .post('/api/v1/roles')
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        code: `TRIP_READER_${suffix}`,
        name: 'Trip Reader',
        reason: 'Phase 5 scope isolation test',
      });
    expect(rA.status).toBe(201);
    createdRoleIds.push(rA.body.data.id);

    const gA = await request(app)
      .put(`/api/v1/roles/${rA.body.data.id}/permissions`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        expectedVersion: rA.body.data.version,
        reason: 'Grant trips.read ALL',
        grants: [{ permissionCode: 'trips.read', scopeCodes: ['ALL'] }],
      });
    expect(gA.status).toBe(200);

    // Role B: trips.update -> ASSIGNED_VEHICLES
    const rB = await request(app)
      .post('/api/v1/roles')
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        code: `TRIP_UPDATER_${suffix}`,
        name: 'Trip Updater',
        reason: 'Phase 5 scope isolation test',
      });
    expect(rB.status).toBe(201);
    createdRoleIds.push(rB.body.data.id);

    const gB = await request(app)
      .put(`/api/v1/roles/${rB.body.data.id}/permissions`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        expectedVersion: rB.body.data.version,
        reason: 'Grant trips.update ASSIGNED_VEHICLES',
        grants: [{ permissionCode: 'trips.update', scopeCodes: ['ASSIGNED_VEHICLES'] }],
      });
    expect(gB.status).toBe(200);

    // Assign both roles to operator
    const assignRes = await request(app)
      .put(`/api/v1/users/${operatorId}/roles`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        roleIds: [rA.body.data.id, rB.body.data.id],
        reason: 'Assign multi-role test',
      });
    expect(assignRes.status).toBe(200);

    const effRes = await request(app)
      .get('/api/v1/auth/permissions')
      .set('Cookie', operatorSession.cookie);
    expect(effRes.status).toBe(200);
    expect(effRes.body.data.permissions['trips.read']).toEqual(['ALL']);
    // trips.update must NOT inherit ALL from trips.read
    expect(effRes.body.data.permissions['trips.update']).toEqual(['ASSIGNED_VEHICLES']);
  });

  it('prevents privilege escalation (non-SuperAdmin cannot assign SUPER_ADMIN or unheld permissions)', async () => {
    const escRole = await request(app)
      .put(`/api/v1/users/${operatorId}/roles`)
      .set('Cookie', delegatedSession.cookie)
      .set('X-CSRF-Token', delegatedSession.csrf)
      .send({
        roleIds: [superRoleId],
        reason: 'Attempted escalation to SUPER_ADMIN',
      });
    expect(escRole.status).toBe(403);

    // Delegated admin tries to grant trips.create (which delegated admin does not hold) to a custom role
    const customRoleId = createdRoleIds[1];
    const detail = await request(app)
      .get(`/api/v1/roles/${customRoleId}`)
      .set('Cookie', superSession.cookie);
    const escPerm = await request(app)
      .put(`/api/v1/roles/${customRoleId}/permissions`)
      .set('Cookie', delegatedSession.cookie)
      .set('X-CSRF-Token', delegatedSession.csrf)
      .send({
        expectedVersion: detail.body.data.version,
        reason: 'Attempted permission escalation',
        grants: [{ permissionCode: 'trips.create', scopeCodes: ['ALL'] }],
      });
    expect(escPerm.status).toBe(403);
  });

  it('protects SUPER_ADMIN system role from permission edits and archival', async () => {
    const superDetail = await request(app)
      .get(`/api/v1/roles/${superRoleId}`)
      .set('Cookie', superSession.cookie);

    const editPerms = await request(app)
      .put(`/api/v1/roles/${superRoleId}/permissions`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        expectedVersion: superDetail.body.data.version,
        reason: 'Should fail on system role',
        grants: [],
      });
    expect(editPerms.status).toBe(422);

    const archRes = await request(app)
      .post(`/api/v1/roles/${superRoleId}/archive`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        expectedVersion: superDetail.body.data.version,
        reason: 'Should fail on system role',
      });
    expect(archRes.status).toBe(422);
  });

  it('prevents removing SUPER_ADMIN or deactivating the last active Super Administrator', async () => {
    // Find all active SUPER_ADMIN users except our test superAdminId; if none other than 0001 (which may or may not be active in trip_test),
    // verify in a controlled way: temporarily check count of other active SUPER_ADMIN users
    const otherActiveSupers = await prisma.userRole.findMany({
      where: {
        roleId: superRoleId,
        isActive: true,
        userId: { not: superAdminId },
        user: { status: 'active', isActivated: true },
      },
      select: { id: true },
    });

    if (otherActiveSupers.length === 0) {
      const remRes = await request(app)
        .put(`/api/v1/users/${superAdminId}/roles`)
        .set('Cookie', superSession.cookie)
        .set('X-CSRF-Token', superSession.csrf)
        .send({
          roleIds: [],
          reason: 'Should fail removing last super admin',
        });
      expect(remRes.status).toBe(422);

      const deactRes = await request(app)
        .patch(`/api/v1/users/${superAdminId}/status`)
        .set('Cookie', superSession.cookie)
        .set('X-CSRF-Token', superSession.csrf)
        .send({
          status: 'suspended',
          reason: 'Should fail suspending last super admin',
        });
      expect(deactRes.status).toBe(422);
    }
  });

  it('immediately revokes effective permissions via authVersion bump when role is archived', async () => {
    const roleToArchiveId = createdRoleIds[1]; // TRIP_READER
    const detail = await request(app)
      .get(`/api/v1/roles/${roleToArchiveId}`)
      .set('Cookie', superSession.cookie);

    const beforeUser = await prisma.user.findUniqueOrThrow({ where: { id: operatorId } });

    const archRes = await request(app)
      .post(`/api/v1/roles/${roleToArchiveId}/archive`)
      .set('Cookie', superSession.cookie)
      .set('X-CSRF-Token', superSession.csrf)
      .send({
        expectedVersion: detail.body.data.version,
        reason: 'Archive role to test immediate revocation',
      });
    expect(archRes.status).toBe(200);

    const afterUser = await prisma.user.findUniqueOrThrow({ where: { id: operatorId } });
    expect(afterUser.authVersion).toBeGreaterThan(beforeUser.authVersion);

    // Next request by operator immediately reflects archived role removal
    const effAfter = await request(app)
      .get('/api/v1/auth/permissions')
      .set('Cookie', operatorSession.cookie);
    expect(effAfter.status).toBe(200);
    expect(effAfter.body.data.permissions['trips.read']).toBeUndefined();
  });
});
