import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { sessionService } from '../sessions/session.service.js';
import { loginRateLimiter } from '../auth/rate-limit.service.js';
import { securityPolicyResolver } from './security-policy.resolver.js';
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

describe('Phase 4: Database-Driven Security Settings & Advanced Session Management', () => {
  const createdUserIds: string[] = [];
  const suffix = Date.now().toString().slice(-5);

  const adminCode = `97${suffix}`;
  const stdCode = `07${suffix}`;
  let adminId: string;
  let stdUserId: string;
  let adminCookie: string;
  let adminCsrf: string;
  let originalPolicy: any;

  beforeAll(async () => {
    await seedSecuritySettings(prisma);
    originalPolicy = await prisma.securitySettings.findUniqueOrThrow({
      where: { singletonKey: 'GLOBAL' },
    });

    const hash = await bcrypt.hash('Phase4Pass!2026', 10);

    const admin = await prisma.user.create({
      data: {
        userCode: adminCode,
        fullName: 'Phase 4 Admin',
        email: 'p4-admin@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        isBootstrapAdmin: true,
        credential: {
          create: { passwordHash: hash, mustChangePassword: false, passwordUpdatedAt: new Date() },
        },
      },
    });
    adminId = admin.id;
    createdUserIds.push(adminId);

    await seedRbacFoundation(prisma);
    const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({
      data: { userId: adminId, roleId: superRole.id, isActive: true, reason: 'Test fixture' },
    });

    const std = await prisma.user.create({
      data: {
        userCode: stdCode,
        fullName: 'Phase 4 Standard User',
        email: 'p4-std@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        isBootstrapAdmin: false,
        credential: {
          create: { passwordHash: hash, mustChangePassword: false, passwordUpdatedAt: new Date() },
        },
      },
    });
    stdUserId = std.id;
    createdUserIds.push(stdUserId);

    const { rawToken } = await sessionService.createSession({ userId: adminId });
    adminCsrf = 'p4-admin-csrf-token-123456';
    adminCookie = `ts_session=${encodeURIComponent(rawToken)}; ts_csrf=${adminCsrf}`;
  });

  beforeEach(() => {
    loginRateLimiter.clearAll();
    securityPolicyResolver.invalidateCache();
  });

  afterAll(async () => {
    // Restore original policy values in trip_test
    if (originalPolicy) {
      await prisma.securitySettings.update({
        where: { singletonKey: 'GLOBAL' },
        data: {
          idleTimeoutMinutes: originalPolicy.idleTimeoutMinutes,
          absoluteLifetimeHours: originalPolicy.absoluteLifetimeHours,
          maxConcurrentSessions: originalPolicy.maxConcurrentSessions,
          concurrentSessionPolicy: originalPolicy.concurrentSessionPolicy,
          sessionWarningMinutes: originalPolicy.sessionWarningMinutes,
          minPasswordLength: originalPolicy.minPasswordLength,
          otpLength: originalPolicy.otpLength,
        },
      });
      securityPolicyResolver.invalidateCache();
    }

    if (createdUserIds.length > 0) {
      await prisma.userRole.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  it('enforces seed idempotency, admin authorization, cross-field validation, and optimistic concurrency', async () => {
    const seedRes = await seedSecuritySettings(prisma);
    expect(seedRes.action).toBe('already_exists');

    // Unauthenticated rejected
    const unauth = await request(app).get('/api/v1/security-settings');
    expect(unauth.status).toBe(401);

    // Authorized GET
    const getRes = await request(app)
      .get('/api/v1/security-settings')
      .set('Cookie', adminCookie);
    expect(getRes.status).toBe(200);
    const currentVersion = getRes.body.data.version;

    // Cross-field validation: sessionWarningMinutes >= idleTimeoutMinutes rejected
    const badCross = await request(app)
      .patch('/api/v1/security-settings')
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({
        expectedVersion: currentVersion,
        reason: 'Invalid warning window test',
        idleTimeoutMinutes: 10,
        sessionWarningMinutes: 12,
      });
    expect(badCross.status).toBe(422);

    // Valid update increments version
    const updRes = await request(app)
      .patch('/api/v1/security-settings')
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({
        expectedVersion: currentVersion,
        reason: 'Tighten idle timeout for test',
        idleTimeoutMinutes: 25,
      });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.version).toBe(currentVersion + 1);
    expect(updRes.body.data.idleTimeoutMinutes).toBe(25);

    // Stale version returns 409 CONCURRENCY_CONFLICT
    const staleRes = await request(app)
      .patch('/api/v1/security-settings')
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({
        expectedVersion: currentVersion,
        reason: 'Stale update attempt',
        idleTimeoutMinutes: 30,
      });
    expect(staleRes.status).toBe(409);
  });

  it('enforces maxConcurrentSessions (3) and allows personal session revocation to free slots', async () => {
    const sessions: { token: string; csrf: string }[] = [];

    for (let i = 0; i < 3; i++) {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        userCode: stdCode,
        password: 'Phase4Pass!2026',
      });
      expect(loginRes.status).toBe(200);
      sessions.push({
        token: extractCookie(loginRes, 'ts_session'),
        csrf: extractCookie(loginRes, 'ts_csrf'),
      });
    }

    // 4th login rejected with 409 SESSION_LIMIT_REACHED
    const fourthRes = await request(app).post('/api/v1/auth/login').send({
      userCode: stdCode,
      password: 'Phase4Pass!2026',
    });
    expect(fourthRes.status).toBe(409);
    expect(fourthRes.body.error.code).toBe('SESSION_LIMIT_REACHED');

    // Personal session list & ownership enforcement
    const s1Cookie = `ts_session=${encodeURIComponent(sessions[0].token)}; ts_csrf=${sessions[0].csrf}`;
    const listRes = await request(app).get('/api/v1/auth/sessions').set('Cookie', s1Cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.filter((s: any) => s.state === 'active').length).toBe(3);

    // Revoke other sessions from session 1
    const revokeOthers = await request(app)
      .post('/api/v1/auth/sessions/revoke-others')
      .set('Cookie', s1Cookie)
      .set('x-csrf-token', sessions[0].csrf)
      .send({});
    expect(revokeOthers.status).toBe(200);
    expect(revokeOthers.body.data.revokedCount).toBe(2);

    // Session 2 is now rejected (401)
    const s2Check = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(sessions[1].token)}`);
    expect(s2Check.status).toBe(401);

    // Meaningful activity endpoint works
    const actRes = await request(app)
      .post('/api/v1/auth/activity')
      .set('Cookie', s1Cookie)
      .set('x-csrf-token', sessions[0].csrf)
      .send({});
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.session.expiresAt).toBeTruthy();
  });

  it('supports admin session monitoring, mandatory-reason revocation, and email readiness without secret leakage', async () => {
    const listRes = await request(app)
      .get(`/api/v1/admin/sessions?search=${stdCode}&state=active`)
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
    const targetSessionId = listRes.body.data[0].id;

    // Missing reason rejected
    const noReason = await request(app)
      .post(`/api/v1/admin/sessions/${targetSessionId}/revoke`)
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({ reason: 'no' });
    expect(noReason.status).toBe(400);

    // Valid revocation
    const revokeRes = await request(app)
      .post(`/api/v1/admin/sessions/${targetSessionId}/revoke`)
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({ reason: 'Admin security audit test' });
    expect(revokeRes.status).toBe(200);

    // Email readiness hides secrets
    const emailRes = await request(app)
      .get('/api/v1/security-settings/email-readiness')
      .set('Cookie', adminCookie);
    expect(emailRes.status).toBe(200);
    expect(emailRes.body.data.smtpPassword).toBeUndefined();
    expect(emailRes.body.data.otpHmacSecret).toBeUndefined();
  });
});
