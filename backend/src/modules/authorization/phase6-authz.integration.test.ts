import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { loginRateLimiter } from '../auth/rate-limit.service.js';
import { seedSecuritySettings } from '../../../../scripts/seed-security-settings.js';
import { seedRbacFoundation } from '../../../../scripts/seed-rbac.js';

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
  const res = await request(app).post('/api/v1/auth/login').send({ userCode, password });
  expect(res.status).toBe(200);
  const sid = extractCookie(res, 'ts_session');
  const csrf = extractCookie(res, 'ts_csrf');
  return { cookie: `ts_session=${encodeURIComponent(sid)}; ts_csrf=${csrf}`, csrf };
}

describe('Phase 6: Backend API & Record-Level Scope Authorization', () => {
  const suffix = Date.now().toString().slice(-5);
  const createdUserIds: string[] = [];
  const createdRoleIds: string[] = [];
  const createdDriverIds: string[] = [];
  const createdVehicleIds: string[] = [];
  const createdTripIds: string[] = [];

  let driverAId: string;
  let driverBId: string;
  let vehicleAId: string;
  let vehicleBId: string;
  let tripAId: string;
  let tripBId: string;

  let readOnlyUserId: string;
  let scopedSupUserId: string;
  let selfDriverUserId: string;
  let scopedRoleId: string;

  let readOnlySession: { cookie: string; csrf: string };
  let scopedSupSession: { cookie: string; csrf: string };
  let selfDriverSession: { cookie: string; csrf: string };

  beforeAll(async () => {
    await seedSecuritySettings(prisma);
    await seedRbacFoundation(prisma);

    // Create 2 drivers, 2 vehicles, 2 trips
    const dA = await prisma.driver.create({
      data: {
        driverNumber: `P6DA${suffix}`,
        fullName: 'Phase6 Driver A',
        phone: '9800000001',
        address: 'Yard A',
        licenseNumber: `LICA${suffix}`,
        licenseExpiry: new Date('2030-01-01'),
        joiningDate: new Date('2024-01-01'),
        status: 'active',
      },
    });
    const dB = await prisma.driver.create({
      data: {
        driverNumber: `P6DB${suffix}`,
        fullName: 'Phase6 Driver B',
        phone: '9800000002',
        address: 'Yard B',
        licenseNumber: `LICB${suffix}`,
        licenseExpiry: new Date('2030-01-01'),
        joiningDate: new Date('2024-01-01'),
        status: 'active',
      },
    });
    driverAId = dA.id;
    driverBId = dB.id;
    createdDriverIds.push(driverAId, driverBId);

    const vA = await prisma.vehicle.create({
      data: {
        tlcmVehicleId: `tlcm-p6a-${suffix}`,
        registrationNumber: `TN6A${suffix}`,
        vehicleType: 'Heavy Truck',
        makeModel: 'BharatBenz',
        tonnage: 28,
        status: 'active',
        latestOdometer: 10000,
        assignedTyresCount: 10,
        syncStatus: 'connected',
        lastSyncTime: new Date(),
      },
    });
    const vB = await prisma.vehicle.create({
      data: {
        tlcmVehicleId: `tlcm-p6b-${suffix}`,
        registrationNumber: `TN6B${suffix}`,
        vehicleType: 'Heavy Truck',
        makeModel: 'BharatBenz',
        tonnage: 28,
        status: 'active',
        latestOdometer: 20000,
        assignedTyresCount: 10,
        syncStatus: 'connected',
        lastSyncTime: new Date(),
      },
    });
    vehicleAId = vA.id;
    vehicleBId = vB.id;
    createdVehicleIds.push(vehicleAId, vehicleBId);

    const tA = await prisma.trip.create({
      data: {
        tripNumber: `TRP-P6A-${suffix}`,
        driverId: driverAId,
        vehicleId: vehicleAId,
        startingLocation: 'Chennai',
        finalDestination: 'Bangalore',
        purpose: 'Phase 6 Scope A',
        startDate: new Date('2026-12-01'),
        status: 'draft',
      },
    });
    const tB = await prisma.trip.create({
      data: {
        tripNumber: `TRP-P6B-${suffix}`,
        driverId: driverBId,
        vehicleId: vehicleBId,
        startingLocation: 'Madurai',
        finalDestination: 'Coimbatore',
        purpose: 'Phase 6 Scope B',
        startDate: new Date('2026-12-02'),
        status: 'draft',
      },
    });
    tripAId = tA.id;
    tripBId = tB.id;
    createdTripIds.push(tripAId, tripBId);

    const hash = await bcrypt.hash('Phase6Pass!2026', 8);

    const roUser = await prisma.user.create({
      data: {
        userCode: `61${suffix}`,
        fullName: 'Phase6 ReadOnly',
        email: 'p6-ro@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        credential: { create: { passwordHash: hash, mustChangePassword: false } },
      },
    });
    const supUser = await prisma.user.create({
      data: {
        userCode: `62${suffix}`,
        fullName: 'Phase6 Scoped Supervisor',
        email: 'p6-sup@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        credential: { create: { passwordHash: hash, mustChangePassword: false } },
      },
    });
    const drvUser = await prisma.user.create({
      data: {
        userCode: `63${suffix}`,
        fullName: 'Phase6 Self Driver User',
        email: 'p6-drv@tripsheet.local',
        driverId: driverAId,
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        credential: { create: { passwordHash: hash, mustChangePassword: false } },
      },
    });

    readOnlyUserId = roUser.id;
    scopedSupUserId = supUser.id;
    selfDriverUserId = drvUser.id;
    createdUserIds.push(readOnlyUserId, scopedSupUserId, selfDriverUserId);

    const allScope = await prisma.accessScope.findUniqueOrThrow({ where: { code: 'ALL' } });
    const assignedDriversScope = await prisma.accessScope.findUniqueOrThrow({
      where: { code: 'ASSIGNED_DRIVERS' },
    });
    const assignedVehiclesScope = await prisma.accessScope.findUniqueOrThrow({
      where: { code: 'ASSIGNED_VEHICLES' },
    });
    const selfScope = await prisma.accessScope.findUniqueOrThrow({ where: { code: 'SELF' } });

    // Role 1: ReadOnly (trips.read ALL only)
    const roRole = await prisma.role.create({
      data: { code: `P6_RO_${suffix}`, name: 'P6 ReadOnly', status: 'active' },
    });
    createdRoleIds.push(roRole.id);
    const tripsReadPerm = await prisma.permission.findUniqueOrThrow({ where: { code: 'trips.read' } });
    const rp1 = await prisma.rolePermission.create({
      data: { roleId: roRole.id, permissionId: tripsReadPerm.id },
    });
    await prisma.rolePermissionScope.create({
      data: { rolePermissionId: rp1.id, scopeId: allScope.id },
    });
    await prisma.userRole.create({
      data: { userId: readOnlyUserId, roleId: roRole.id, isActive: true, reason: 'P6 RO fixture' },
    });

    // Role 2: Scoped Supervisor (drivers.read ASSIGNED_DRIVERS, trips.read ASSIGNED_DRIVERS, vehicles.read ASSIGNED_VEHICLES, settlements.read ASSIGNED_DRIVERS)
    const supRole = await prisma.role.create({
      data: { code: `P6_SUP_${suffix}`, name: 'P6 Scoped Sup', status: 'active' },
    });
    scopedRoleId = supRole.id;
    createdRoleIds.push(supRole.id);

    const grantScoped = async (permCode: string, scopeId: string) => {
      const p = await prisma.permission.findUniqueOrThrow({ where: { code: permCode } });
      const rp = await prisma.rolePermission.create({ data: { roleId: supRole.id, permissionId: p.id } });
      await prisma.rolePermissionScope.create({ data: { rolePermissionId: rp.id, scopeId } });
    };
    await grantScoped('drivers.read', assignedDriversScope.id);
    await grantScoped('trips.read', assignedDriversScope.id);
    await grantScoped('vehicles.read', assignedVehiclesScope.id);
    await grantScoped('settlements.read', assignedDriversScope.id);

    await prisma.userRole.create({
      data: { userId: scopedSupUserId, roleId: supRole.id, isActive: true, reason: 'P6 Sup fixture' },
    });
    // Assign Driver A and Vehicle A to Scoped Supervisor
    await prisma.userScopeAssignment.create({
      data: {
        userId: scopedSupUserId,
        scopeId: assignedDriversScope.id,
        resourceType: 'driver',
        resourceId: driverAId,
        isActive: true,
        reason: 'P6 assigned driver A',
      },
    });
    await prisma.userScopeAssignment.create({
      data: {
        userId: scopedSupUserId,
        scopeId: assignedVehiclesScope.id,
        resourceType: 'vehicle',
        resourceId: vehicleAId,
        isActive: true,
        reason: 'P6 assigned vehicle A',
      },
    });

    // Role 3: Self Driver (drivers.read SELF, trips.read SELF)
    const selfRole = await prisma.role.create({
      data: { code: `P6_SELF_${suffix}`, name: 'P6 Self Driver', status: 'active' },
    });
    createdRoleIds.push(selfRole.id);
    for (const code of ['drivers.read', 'trips.read']) {
      const p = await prisma.permission.findUniqueOrThrow({ where: { code } });
      const rp = await prisma.rolePermission.create({ data: { roleId: selfRole.id, permissionId: p.id } });
      await prisma.rolePermissionScope.create({ data: { rolePermissionId: rp.id, scopeId: selfScope.id } });
    }
    await prisma.userRole.create({
      data: { userId: selfDriverUserId, roleId: selfRole.id, isActive: true, reason: 'P6 Self fixture' },
    });

    readOnlySession = await loginAs(`61${suffix}`, 'Phase6Pass!2026');
    scopedSupSession = await loginAs(`62${suffix}`, 'Phase6Pass!2026');
    selfDriverSession = await loginAs(`63${suffix}`, 'Phase6Pass!2026');
  });

  beforeEach(() => {
    loginRateLimiter.clearAll();
  });

  afterAll(async () => {
    if (createdTripIds.length > 0) {
      await prisma.trip.deleteMany({ where: { id: { in: createdTripIds } } });
    }
    if (createdDriverIds.length > 0) {
      await prisma.driver
        .deleteMany({ where: { id: { in: createdDriverIds } } })
        .catch(() => {
          // Ignore if another parallel test (e.g., payroll) temporarily referenced a test driver
        });
    }
    if (createdVehicleIds.length > 0) {
      await prisma.vehicle.deleteMany({ where: { id: { in: createdVehicleIds } } });
    }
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

  it('rejects unauthenticated requests across operational endpoints with 401 while keeping /health public', async () => {
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);

    const protectedGets = [
      '/api/v1/drivers',
      '/api/v1/vehicles',
      '/api/v1/trips',
      '/api/v1/expenses',
      '/api/v1/advances',
      '/api/v1/fuel-topups',
      '/api/v1/fuel-deductions',
      '/api/v1/payroll',
      '/api/v1/salary-structures',
      '/api/v1/audit-logs',
      '/api/v1/integration-jobs',
      '/api/v1/bata/status',
    ];
    for (const ep of protectedGets) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(401);
    }
  });

  it('enforces permission-based 403 rejection for missing capabilities and financial isolation', async () => {
    // ReadOnly user has trips.read, so GET /trips succeeds
    const okTrips = await request(app)
      .get('/api/v1/trips')
      .set('Cookie', readOnlySession.cookie);
    expect(okTrips.status).toBe(200);

    // ReadOnly user lacks trips.create, expenses.review, advances.create, payroll.read, payroll.generate
    const createTrip = await request(app)
      .post('/api/v1/trips')
      .set('Cookie', readOnlySession.cookie)
      .set('x-csrf-token', readOnlySession.csrf)
      .send({});
    expect(createTrip.status).toBe(403);

    const payrollGet = await request(app)
      .get('/api/v1/payroll')
      .set('Cookie', readOnlySession.cookie);
    expect(payrollGet.status).toBe(403);

    const advancePost = await request(app)
      .post('/api/v1/advances')
      .set('Cookie', readOnlySession.cookie)
      .set('x-csrf-token', readOnlySession.csrf)
      .send({});
    expect(advancePost.status).toBe(403);
  });

  it('enforces ASSIGNED_DRIVERS and ASSIGNED_VEHICLES record-level scopes and prevents IDOR', async () => {
    // List drivers returns only Driver A
    const drvList = await request(app)
      .get('/api/v1/drivers')
      .set('Cookie', scopedSupSession.cookie);
    expect(drvList.status).toBe(200);
    const drvIds = drvList.body.data.map((d: any) => d.id);
    expect(drvIds).toContain(driverAId);
    expect(drvIds).not.toContain(driverBId);

    // Direct GET driver B -> 403
    const drvB = await request(app)
      .get(`/api/v1/drivers/${driverBId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(drvB.status).toBe(403);

    // Direct GET trip A -> 200, trip B -> 403
    const trpA = await request(app)
      .get(`/api/v1/trips/${tripAId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(trpA.status).toBe(200);

    const trpB = await request(app)
      .get(`/api/v1/trips/${tripBId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(trpB.status).toBe(403);

    // Direct GET vehicle B -> 403
    const vehB = await request(app)
      .get(`/api/v1/vehicles/${vehicleBId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(vehB.status).toBe(403);

    // Settlement for trip B -> 403
    const setB = await request(app)
      .get(`/api/v1/settlements/trip/${tripBId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(setB.status).toBe(403);
  });

  it('enforces SELF scope via verified user.driverId and blocks access to other drivers', async () => {
    const drvA = await request(app)
      .get(`/api/v1/drivers/${driverAId}`)
      .set('Cookie', selfDriverSession.cookie);
    expect(drvA.status).toBe(200);

    const drvB = await request(app)
      .get(`/api/v1/drivers/${driverBId}`)
      .set('Cookie', selfDriverSession.cookie);
    expect(drvB.status).toBe(403);

    const trpList = await request(app)
      .get('/api/v1/trips')
      .set('Cookie', selfDriverSession.cookie);
    expect(trpList.status).toBe(200);
    const trpIds = trpList.body.data.map((t: any) => t.id);
    expect(trpIds).toContain(tripAId);
    expect(trpIds).not.toContain(tripBId);
  });

  it('immediately revokes access when user role is revoked', async () => {
    await prisma.userRole.updateMany({
      where: { userId: scopedSupUserId, roleId: scopedRoleId, isActive: true },
      data: { isActive: false, revokedAt: new Date(), reason: 'P6 immediate revocation test' },
    });
    await prisma.user.update({
      where: { id: scopedSupUserId },
      data: { authVersion: { increment: 1 } },
    });

    const denied = await request(app)
      .get(`/api/v1/trips/${tripAId}`)
      .set('Cookie', scopedSupSession.cookie);
    expect(denied.status).toBe(403);
  });
});
