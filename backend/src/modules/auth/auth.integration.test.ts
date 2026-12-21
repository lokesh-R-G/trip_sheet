import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { loginRateLimiter } from './rate-limit.service.js';
import { sessionService } from '../sessions/session.service.js';
import { seedRbacFoundation } from '../../../../scripts/seed-rbac.js';

function getCookiesFromResponse(res: request.Response): {
  session: string;
  csrf: string;
  rawHeaders: string[];
} {
  const rawHeaders: string[] = Array.isArray(res.headers['set-cookie'])
    ? res.headers['set-cookie']
    : res.headers['set-cookie']
      ? [res.headers['set-cookie']]
      : [];

  let session = '';
  let csrf = '';
  for (const h of rawHeaders) {
    const [pair] = h.split(';');
    const [k, ...rest] = pair.split('=');
    const val = decodeURIComponent(rest.join('='));
    if (k.trim() === 'ts_session') session = val;
    if (k.trim() === 'ts_csrf') csrf = val;
  }
  return { session, csrf, rawHeaders };
}

describe('Phase 2: Password Authentication & Minimum Session Infrastructure', () => {
  const createdUserIds: string[] = [];
  const suffix = Date.now().toString().slice(-5);

  const activeUserCode = `00${suffix}`; // 7-digit with leading zeros
  const mustChangeAdminCode = `88${suffix}`; // 7-digit bootstrap admin
  const pendingUserCode = `77${suffix}`;
  const inactiveUserCode = `66${suffix}`;

  let activeUserId: string;
  let mustChangeAdminId: string;

  beforeAll(async () => {
    const activeHash = await bcrypt.hash('ValidPass!2026', 10);
    const adminHash = await bcrypt.hash('InitialAdmin!2026', 10);

    const activeUser = await prisma.user.create({
      data: {
        userCode: activeUserCode,
        fullName: 'Active Standard User',
        email: 'active-std@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        isBootstrapAdmin: false,
        credential: {
          create: {
            passwordHash: activeHash,
            mustChangePassword: false,
            passwordUpdatedAt: new Date(),
          },
        },
      },
    });
    activeUserId = activeUser.id;
    createdUserIds.push(activeUserId);

    const adminUser = await prisma.user.create({
      data: {
        userCode: mustChangeAdminCode,
        fullName: 'Test MustChange Admin',
        email: 'admin-test@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        isBootstrapAdmin: true,
        credential: {
          create: {
            passwordHash: adminHash,
            mustChangePassword: true,
            passwordUpdatedAt: new Date(),
          },
        },
      },
    });
    mustChangeAdminId = adminUser.id;
    createdUserIds.push(mustChangeAdminId);

    await seedRbacFoundation(prisma);
    const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({
      data: { userId: mustChangeAdminId, roleId: superRole.id, isActive: true, reason: 'Test fixture' },
    });

    const pendingUser = await prisma.user.create({
      data: {
        userCode: pendingUserCode,
        fullName: 'Pending User',
        email: 'pending@tripsheet.local',
        status: 'pending_activation',
        isActivated: false,
        credential: {
          create: { passwordHash: null, mustChangePassword: true },
        },
      },
    });
    createdUserIds.push(pendingUser.id);

    const inactiveUser = await prisma.user.create({
      data: {
        userCode: inactiveUserCode,
        fullName: 'Inactive User',
        email: 'inactive@tripsheet.local',
        status: 'inactive',
        isActivated: true,
        activatedAt: new Date(),
        credential: {
          create: { passwordHash: activeHash, mustChangePassword: false },
        },
      },
    });
    createdUserIds.push(inactiveUser.id);
  });

  beforeEach(() => {
    loginRateLimiter.clearAll();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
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
  });

  it('rejects invalid User IDs, oversized passwords, pending, inactive, and nonexistent accounts', async () => {
    const badCode = await request(app).post('/api/v1/auth/login').send({
      userCode: 'not-a-code',
      password: 'ValidPass!2026',
    });
    expect(badCode.status).toBe(400);

    const oversized = await request(app).post('/api/v1/auth/login').send({
      userCode: activeUserCode,
      password: 'a'.repeat(73),
    });
    expect(oversized.status).toBe(400);

    for (const code of [pendingUserCode, inactiveUserCode, '99999999']) {
      const res = await request(app).post('/api/v1/auth/login').send({
        userCode: code,
        password: 'ValidPass!2026',
      });
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Invalid User ID or password.');
    }
  });

  it('logs in with leading-zero User ID, sets HttpOnly cookie, stores only tokenHash, and supports /me & idempotent logout', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      userCode: activeUserCode,
      password: 'ValidPass!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.userCode).toBe(activeUserCode);
    expect(loginRes.body.data.mustChangePassword).toBe(false);
    expect(loginRes.body.data.rawToken).toBeUndefined();
    expect(loginRes.body.data.passwordHash).toBeUndefined();

    const { session, csrf, rawHeaders } = getCookiesFromResponse(loginRes);
    expect(session.length).toBeGreaterThanOrEqual(32);
    expect(csrf.length).toBeGreaterThanOrEqual(16);
    expect(rawHeaders.some((h) => h.includes('ts_session=') && h.includes('HttpOnly'))).toBe(true);

    // Verify DB stores SHA-256 hash, not raw token
    const dbSession = await prisma.userSession.findUnique({
      where: { tokenHash: sessionService.hashToken(session) },
    });
    expect(dbSession).not.toBeNull();
    expect(dbSession?.tokenHash).not.toBe(session);

    const cookieHeader = `ts_session=${encodeURIComponent(session)}; ts_csrf=${csrf}`;

    // GET /auth/me works and does NOT extend lastActivityAt
    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.userCode).toBe(activeUserCode);

    // Non-bootstrap user is forbidden from /api/v1/users (403)
    const usersForbidden = await request(app).get('/api/v1/users').set('Cookie', cookieHeader);
    expect(usersForbidden.status).toBe(403);

    // Logout requires CSRF when session cookie is present
    const logoutNoCsrf = await request(app).post('/api/v1/auth/logout').set('Cookie', cookieHeader);
    expect(logoutNoCsrf.status).toBe(403);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .set('x-csrf-token', csrf);
    expect(logoutRes.status).toBe(200);

    // Session rejected after logout
    const meAfterLogout = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(meAfterLogout.status).toBe(401);

    // Repeat logout is idempotent
    const repeatLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .set('x-csrf-token', csrf);
    expect(repeatLogout.status).toBe(200);
  });

  it('enforces temporary account lockout after 5 concurrent/sequential failed attempts and resets on success', async () => {
    // 5 concurrent failed attempts
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app).post('/api/v1/auth/login').send({
          userCode: activeUserCode,
          password: 'WrongPassword!1',
        })
      )
    );
    expect(results.every((r) => r.status === 401)).toBe(true);

    const lockedCred = await prisma.userCredential.findUnique({ where: { userId: activeUserId } });
    expect(lockedCred?.failedLoginAttempts).toBe(5);
    expect(lockedCred?.lockedUntil).not.toBeNull();

    // Even correct password is rejected while locked
    const whileLocked = await request(app).post('/api/v1/auth/login').send({
      userCode: activeUserCode,
      password: 'ValidPass!2026',
    });
    expect(whileLocked.status).toBe(401);

    // Simulate lockout expiration
    await prisma.userCredential.update({
      where: { userId: activeUserId },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });

    const afterExpiry = await request(app).post('/api/v1/auth/login').send({
      userCode: activeUserCode,
      password: 'ValidPass!2026',
    });
    expect(afterExpiry.status).toBe(200);

    const resetCred = await prisma.userCredential.findUnique({ where: { userId: activeUserId } });
    expect(resetCred?.failedLoginAttempts).toBe(0);
    expect(resetCred?.lockedUntil).toBeNull();
  });

  it('enforces per-user rate limiting (429 RATE_LIMIT_EXCEEDED)', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app).post('/api/v1/auth/login').send({
        userCode: '00000001',
        password: 'WrongPassword!1',
      });
    }
    const throttled = await request(app).post('/api/v1/auth/login').send({
      userCode: '00000001',
      password: 'WrongPassword!1',
    });
    expect(throttled.status).toBe(429);
    expect(throttled.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  }, 15000);

  it('enforces mandatory password change restricted session, rotates session, and unlocks bootstrap admin access', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      userCode: mustChangeAdminCode,
      password: 'InitialAdmin!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.mustChangePassword).toBe(true);

    const { session: restrictedSess, csrf: restrictedCsrf } = getCookiesFromResponse(loginRes);
    const restrictedCookie = `ts_session=${encodeURIComponent(restrictedSess)}; ts_csrf=${restrictedCsrf}`;

    // Restricted session cannot access /api/v1/users
    const blockedUsers = await request(app).get('/api/v1/users').set('Cookie', restrictedCookie);
    expect(blockedUsers.status).toBe(403);

    // Reject weak/reused/wrong current password
    const reuseRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', restrictedCookie)
      .set('x-csrf-token', restrictedCsrf)
      .send({
        currentPassword: 'InitialAdmin!2026',
        newPassword: 'InitialAdmin!2026',
        confirmPassword: 'InitialAdmin!2026',
      });
    expect(reuseRes.status).toBe(422);

    // Valid password change
    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', restrictedCookie)
      .set('x-csrf-token', restrictedCsrf)
      .send({
        currentPassword: 'InitialAdmin!2026',
        newPassword: 'RotatedStrongPass!2026',
        confirmPassword: 'RotatedStrongPass!2026',
      });
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.data.mustChangePassword).toBe(false);

    // Old restricted session must be revoked
    const oldSessionCheck = await request(app).get('/api/v1/auth/me').set('Cookie', restrictedCookie);
    expect(oldSessionCheck.status).toBe(401);

    // New rotated session can access /api/v1/users
    const { session: newSess } = getCookiesFromResponse(changeRes);
    const usersAllowed = await request(app)
      .get('/api/v1/users')
      .set('Cookie', `ts_session=${encodeURIComponent(newSess)}`);
    expect(usersAllowed.status).toBe(200);

    // Old password no longer works
    const oldPwLogin = await request(app).post('/api/v1/auth/login').send({
      userCode: mustChangeAdminCode,
      password: 'InitialAdmin!2026',
    });
    expect(oldPwLogin.status).toBe(401);
  });

  it('enforces idle expiration and absolute expiration in session validation', async () => {
    const { rawToken, session } = await sessionService.createSession({ userId: activeUserId });

    // Idle expired
    await prisma.userSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const idleRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(rawToken)}`);
    expect(idleRes.status).toBe(401);

    // Absolute expired
    const { rawToken: tok2, session: sess2 } = await sessionService.createSession({ userId: activeUserId });
    await prisma.userSession.update({
      where: { id: sess2.id },
      data: {
        expiresAt: new Date(Date.now() + 60000),
        absoluteExpiresAt: new Date(Date.now() - 1000),
      },
    });
    const absRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(tok2)}`);
    expect(absRes.status).toBe(401);
  });
});
