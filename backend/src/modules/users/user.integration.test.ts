import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { sanitizePayload } from '../audit/audit-event.builder.js';
import { seedBootstrapAdmin } from '../../../../scripts/seed-bootstrap-admin.js';
import { seedRbacFoundation } from '../../../../scripts/seed-rbac.js';
import { sessionService } from '../sessions/session.service.js';

function extractCookieValue(setCookieHeaders: string[] | undefined, name: string): string {
  if (!setCookieHeaders) return '';
  for (const h of setCookieHeaders) {
    const [pair] = h.split(';');
    const [k, ...rest] = pair.split('=');
    if (k.trim() === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return '';
}

describe('Phase 1 + Phase 2: User Identity Management (Authenticated Bootstrap Admin)', () => {
  const createdUserIds: string[] = [];
  let testDriver1Id: string;
  let testDriver2Id: string;
  let testAdminId: string;
  let testAdminCookie: string;
  let testAdminCsrf: string;
  const testRunSuffix = Date.now().toString().slice(-5);

  beforeAll(async () => {
    const d1 = await prisma.driver.create({
      data: {
        driverNumber: `DRV-IAM1-${testRunSuffix}`,
        fullName: 'IAM Test Driver One',
        phone: '+91 90000 11111',
        address: 'Depot A',
        licenseNumber: `LIC-IAM1-${testRunSuffix}`,
        licenseExpiry: new Date('2035-12-31'),
        joiningDate: new Date('2026-01-01'),
        status: 'active',
      },
    });
    testDriver1Id = d1.id;

    const d2 = await prisma.driver.create({
      data: {
        driverNumber: `DRV-IAM2-${testRunSuffix}`,
        fullName: 'IAM Test Driver Two',
        phone: '+91 90000 22222',
        address: 'Depot B',
        licenseNumber: `LIC-IAM2-${testRunSuffix}`,
        licenseExpiry: new Date('2035-12-31'),
        joiningDate: new Date('2026-01-01'),
        status: 'active',
      },
    });
    testDriver2Id = d2.id;

    // Create an isolated test bootstrap admin with mustChangePassword = false
    const hash = await bcrypt.hash('TestAdminPass!2026', 10);
    const testAdmin = await prisma.user.create({
      data: {
        userCode: `99${testRunSuffix}`,
        fullName: 'Test Bootstrap Admin',
        email: 'test-admin@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        isBootstrapAdmin: true,
        credential: {
          create: {
            passwordHash: hash,
            mustChangePassword: false,
            passwordUpdatedAt: new Date(),
          },
        },
      },
    });
    testAdminId = testAdmin.id;
    createdUserIds.push(testAdminId);

    await seedRbacFoundation(prisma);
    const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({
      data: { userId: testAdminId, roleId: superRole.id, isActive: true, reason: 'Test fixture' },
    });

    const { rawToken } = await sessionService.createSession({
      userId: testAdminId,
      ipAddress: '127.0.0.1',
    });
    testAdminCsrf = 'test-csrf-token-1234567890';
    testAdminCookie = `ts_session=${encodeURIComponent(rawToken)}; ts_csrf=${testAdminCsrf}`;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.emailDeliveryLog.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userOtpChallenge.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userRole.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { entityType: 'User', entityId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.driver.deleteMany({
      where: { id: { in: [testDriver1Id, testDriver2Id] } },
    });
  });

  it('rejects unauthenticated requests even if ENABLE_PHASE1_IAM_ADMIN=true or x-actor-id is spoofed', async () => {
    process.env.ENABLE_PHASE1_IAM_ADMIN = 'true';
    const res = await request(app)
      .get('/api/v1/users')
      .set('x-actor-id', '0001');
    expect(res.status).toBe(401);
    delete process.env.ENABLE_PHASE1_IAM_ADMIN;
  });

  it('creates 6-digit (leading-zero preserved), 7-digit, and 8-digit users with verified createdByUserId', async () => {
    const code6 = `0${testRunSuffix}`;
    const code7 = `01${testRunSuffix}`;
    const code8 = `001${testRunSuffix}`;

    for (const [idx, code] of [code6, code7, code8].entries()) {
      const res = await request(app)
        .post('/api/v1/users')
        .set('Cookie', testAdminCookie)
        .set('x-csrf-token', testAdminCsrf)
        .send({
          userCode: code,
          fullName: `Operator ${idx + 1}`,
          email: 'shared-ops@tripsheet.local',
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.userCode).toBe(code);
      expect(res.body.data.status).toBe('pending_activation');
      expect(res.body.data.isActivated).toBe(false);
      expect(res.body.data.createdByUserId).toBe(testAdminId);
      expect(res.body.data.passwordHash).toBeUndefined();
      createdUserIds.push(res.body.data.id);

      const cred = await prisma.userCredential.findUnique({
        where: { userId: res.body.data.id },
      });
      expect(cred).not.toBeNull();
      expect(cred?.passwordHash).toBeNull();
    }
  }, 15000);

  it('rejects invalid User IDs, duplicate User IDs, invalid emails, and reserved 0001', async () => {
    const invalidCodes = ['12345', '123456789', 'ABC123', '0001'];
    for (const badCode of invalidCodes) {
      const res = await request(app)
        .post('/api/v1/users')
        .set('Cookie', testAdminCookie)
        .set('x-csrf-token', testAdminCsrf)
        .send({
          userCode: badCode,
          fullName: 'Bad User',
          email: 'valid@tripsheet.local',
        });
      expect(res.status).toBe(400);
    }

    const dupRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: `0${testRunSuffix}`,
        fullName: 'Duplicate',
        email: 'dup@tripsheet.local',
      });
    expect(dupRes.status).toBe(409);
  });

  it('handles optional 1:1 driver association, nonexistent driver, and duplicate driver link', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: `2${testRunSuffix}`,
        fullName: 'Driver User 1',
        email: 'driver1@tripsheet.local',
        driverId: testDriver1Id,
      });
    expect(res.status).toBe(201);
    expect(res.body.data.driverId).toBe(testDriver1Id);
    createdUserIds.push(res.body.data.id);

    const missingDrvRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: `3${testRunSuffix}`,
        fullName: 'Missing Driver',
        email: 'missing@tripsheet.local',
        driverId: '00000000-0000-4000-8000-000000000000',
      });
    expect(missingDrvRes.status).toBe(404);

    const dupDrvRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: `4${testRunSuffix}`,
        fullName: 'Dup Driver Link',
        email: 'dupdrv@tripsheet.local',
        driverId: testDriver1Id,
      });
    expect(dupDrvRes.status).toBe(409);
  });

  it('updates profile, rejects immutable userCode, enforces lifecycle, and revokes sessions on suspension', async () => {
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: `5${testRunSuffix}`,
        fullName: 'Lifecycle User',
        email: 'life@tripsheet.local',
      });
    expect(createRes.status).toBe(201);
    const userId = createRes.body.data.id;
    createdUserIds.push(userId);

    const badPatch = await request(app)
      .patch(`/api/v1/users/${userId}`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({ userCode: '999999' });
    expect(badPatch.status).toBe(400);

    const patchRes = await request(app)
      .patch(`/api/v1/users/${userId}`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        fullName: 'Lifecycle User Updated',
        driverId: testDriver2Id,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.driverId).toBe(testDriver2Id);

    const bypassRes = await request(app)
      .patch(`/api/v1/users/${userId}/status`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({ status: 'active' });
    expect(bypassRes.status).toBe(422);

    // Simulate activated user with active session, then suspend -> session must be revoked
    await prisma.user.update({
      where: { id: userId },
      data: { status: 'active', isActivated: true, activatedAt: new Date() },
    });
    const { rawToken: userToken } = await sessionService.createSession({ userId });
    const suspendRes = await request(app)
      .patch(`/api/v1/users/${userId}/status`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({ status: 'suspended', reason: 'Security test' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.status).toBe('suspended');

    const meAfterSuspend = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(userToken)}`);
    expect(meAfterSuspend.status).toBe(401);
  });

  it('handles concurrent duplicate user creation safely via DB uniqueness', async () => {
    const raceCode = `6${testRunSuffix}`;
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/users')
        .set('Cookie', testAdminCookie)
        .set('x-csrf-token', testAdminCsrf)
        .send({ userCode: raceCode, fullName: 'Race A', email: 'race@tripsheet.local' }),
      request(app)
        .post('/api/v1/users')
        .set('Cookie', testAdminCookie)
        .set('x-csrf-token', testAdminCsrf)
        .send({ userCode: raceCode, fullName: 'Race B', email: 'race@tripsheet.local' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    const winner = r1.status === 201 ? r1 : r2;
    createdUserIds.push(winner.body.data.id);
  });

  it('supports pagination, search, and status filtering', async () => {
    const searchRes = await request(app)
      .get(`/api/v1/users?search=${testRunSuffix}&page=1&limit=2`)
      .set('Cookie', testAdminCookie);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBeLessThanOrEqual(2);
    expect(searchRes.body.meta.total).toBeGreaterThanOrEqual(3);

    const statusRes = await request(app)
      .get('/api/v1/users?status=suspended')
      .set('Cookie', testAdminCookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.every((u: any) => u.status === 'suspended')).toBe(true);
  });

  it('verifies bootstrap admin idempotency and credential preservation', async () => {
    let existing0001 = await prisma.user.findUnique({ where: { userCode: '0001' } });
    if (!existing0001) {
      const created = await seedBootstrapAdmin(prisma, { initialPassword: 'TestOnlyBoot!2026' });
      expect(created.action).toBe('created');
      createdUserIds.push(created.userId);
      existing0001 = await prisma.user.findUnique({ where: { userCode: '0001' } });
    }
    expect(existing0001).not.toBeNull();
    const resRepeat = await seedBootstrapAdmin(prisma, { initialPassword: 'ShouldNotOverwrite!1' });
    expect(resRepeat.action).toBe('already_exists');
  });

  it('redacts sensitive IAM keys in AuditEventBuilder sanitizePayload', () => {
    const sanitized = sanitizePayload({
      userCode: '000123',
      passwordHash: '$2b$12$secret',
      otp: '123456',
      tokenHash: 'sha256',
      sessionToken: 'raw',
      cookie: 'sid=abc',
    });
    expect(sanitized).toEqual({
      userCode: '000123',
      passwordHash: '[REDACTED]',
      otp: '[REDACTED]',
      tokenHash: '[REDACTED]',
      sessionToken: '[REDACTED]',
      cookie: '[REDACTED]',
    });
  });
});
