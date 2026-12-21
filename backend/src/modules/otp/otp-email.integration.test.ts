import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { sessionService } from '../sessions/session.service.js';
import { emailService } from '../email/email.service.js';
import { EmailMessagePayload, EmailTransport } from '../email/email.types.js';
import { loginRateLimiter } from '../auth/rate-limit.service.js';
import { seedRbacFoundation } from '../../../../scripts/seed-rbac.js';

class MockTestEmailTransport implements EmailTransport {
  public sentMessages: EmailMessagePayload[] = [];
  public nextResult: { accepted: boolean; failureCode?: string | null } = {
    accepted: true,
    failureCode: null,
  };

  public async sendMail(message: EmailMessagePayload) {
    this.sentMessages.push(message);
    if (!this.nextResult.accepted) {
      return {
        accepted: false,
        providerMessageId: null,
        failureCode: this.nextResult.failureCode || 'SMTP_CONNECTION_FAILED',
      };
    }
    return {
      accepted: true,
      providerMessageId: `<mock-${Date.now()}@test.local>`,
      failureCode: null,
    };
  }

  public extractOtpFromLastEmail(): string {
    const last = this.sentMessages[this.sentMessages.length - 1];
    const match = last?.text.match(/(?:Activation|Recovery) OTP:\s*(\d{6})/);
    if (!match) {
      throw new Error('OTP not found in mock email text');
    }
    return match[1];
  }
}

describe('Phase 3: OTP Verification, Email Delivery, Account Activation & Password Recovery', () => {
  const createdUserIds: string[] = [];
  const suffix = Date.now().toString().slice(-5);
  const transport = new MockTestEmailTransport();

  let testAdminId: string;
  let testAdminCookie: string;
  let testAdminCsrf: string;

  beforeAll(async () => {
    process.env.OTP_HMAC_SECRET = 'test-only-hmac-secret-at-least-32-characters-long-123456';
    emailService.setTransport(transport);

    const hash = await bcrypt.hash('TestAdmin!2026', 10);
    const admin = await prisma.user.create({
      data: {
        userCode: `98${suffix}`,
        fullName: 'Phase 3 Test Admin',
        email: 'p3-admin@tripsheet.local',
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
    testAdminId = admin.id;
    createdUserIds.push(testAdminId);

    await seedRbacFoundation(prisma);
    const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await prisma.userRole.create({
      data: { userId: testAdminId, roleId: superRole.id, isActive: true, reason: 'Test fixture' },
    });

    const { rawToken } = await sessionService.createSession({ userId: testAdminId });
    testAdminCsrf = 'p3-test-csrf-token-123456';
    testAdminCookie = `ts_session=${encodeURIComponent(rawToken)}; ts_csrf=${testAdminCsrf}`;
  });

  beforeEach(() => {
    transport.sentMessages = [];
    transport.nextResult = { accepted: true, failureCode: null };
    loginRateLimiter.clearAll();
  });

  afterAll(async () => {
    emailService.resetTransport();
    delete process.env.OTP_HMAC_SECRET;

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
  });

  it('creates pending user, sends activation OTP via HMAC storage, and handles SMTP failure without losing user', async () => {
    // 1. SMTP failure preserves pending user
    transport.nextResult = { accepted: false, failureCode: 'SMTP_CONNECTION_FAILED' };
    const failCode = `01${suffix}`;
    const failCreate = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: failCode,
        fullName: 'SMTP Fail User',
        email: 'shared-inbox@tripsheet.local',
      });
    expect(failCreate.status).toBe(201);
    expect(failCreate.body.data.status).toBe('pending_activation');
    expect(failCreate.body.data.isActivated).toBe(false);
    expect(failCreate.body.data.latestActivationEmail.status).toBe('failed');
    expect(failCreate.body.data.latestActivationEmail.failureCode).toBe('SMTP_CONNECTION_FAILED');
    createdUserIds.push(failCreate.body.data.id);

    // Resend within 60s cooldown is rejected (429 OTP_RESEND_COOLDOWN)
    const cooldownRes = await request(app)
      .post(`/api/v1/users/${failCreate.body.data.id}/resend-activation`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({});
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.body.error.code).toBe('OTP_RESEND_COOLDOWN');

    // Move challenge createdAt back 61s to test resend success
    await prisma.userOtpChallenge.updateMany({
      where: { userId: failCreate.body.data.id },
      data: { createdAt: new Date(Date.now() - 61000) },
    });
    transport.nextResult = { accepted: true, failureCode: null };
    const resendRes = await request(app)
      .post(`/api/v1/users/${failCreate.body.data.id}/resend-activation`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({});
    expect(resendRes.status).toBe(200);
    expect(resendRes.body.data.latestActivationEmail.status).toBe('accepted_by_smtp');

    const otp = transport.extractOtpFromLastEmail();
    expect(otp).toMatch(/^\d{6}$/);

    // Verify no plaintext OTP stored in DB
    const challenges = await prisma.userOtpChallenge.findMany({
      where: { userId: failCreate.body.data.id },
    });
    expect(challenges.every((c) => c.otpHash !== otp && c.otpHash.length === 64)).toBe(true);
  });

  it('activates user with valid OTP, rejects replay/cross-account/wrong OTP, and enables login', async () => {
    const userA = `02${suffix}`;
    const userB = `03${suffix}`;

    const resA = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: userA,
        fullName: 'User Alpha',
        email: 'shared-inbox@tripsheet.local',
      });
    createdUserIds.push(resA.body.data.id);
    const otpA = transport.extractOtpFromLastEmail();

    const resB = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: userB,
        fullName: 'User Beta',
        email: 'shared-inbox@tripsheet.local',
      });
    createdUserIds.push(resB.body.data.id);

    // Cross-account OTP (User A's OTP used for User B with same shared email) must fail
    const crossRes = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: userB,
      otp: otpA,
      newPassword: 'StrongUserPass!2026',
      confirmPassword: 'StrongUserPass!2026',
    });
    expect(crossRes.status).toBe(422);

    // Valid activation for User A
    const actRes = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: userA,
      otp: otpA,
      newPassword: 'StrongUserPass!2026',
      confirmPassword: 'StrongUserPass!2026',
    });
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.activated).toBe(true);

    // Replay must fail
    const replayRes = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: userA,
      otp: otpA,
      newPassword: 'AnotherStrongPass!2026',
      confirmPassword: 'AnotherStrongPass!2026',
    });
    expect(replayRes.status).toBe(422);

    // Login with newly activated account succeeds
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      userCode: userA,
      password: 'StrongUserPass!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.mustChangePassword).toBe(false);
  });

  it('invalidates OTP challenges when registered email is changed by admin', async () => {
    const code = `04${suffix}`;
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: code,
        fullName: 'Email Change User',
        email: 'old-email@tripsheet.local',
      });
    const userId = createRes.body.data.id;
    createdUserIds.push(userId);
    const oldOtp = transport.extractOtpFromLastEmail();

    // Admin updates registered email
    const patchRes = await request(app)
      .patch(`/api/v1/users/${userId}`)
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({ email: 'new-email@tripsheet.local' });
    expect(patchRes.status).toBe(200);

    // Old OTP must be invalidated
    const actRes = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: code,
      otp: oldOtp,
      newPassword: 'ValidNewPassword!2026',
      confirmPassword: 'ValidNewPassword!2026',
    });
    expect(actRes.status).toBe(422);
  });

  it('supports forgot-password recovery, blocks 0001, and revokes all active sessions on reset', async () => {
    // 1. Bootstrap admin 0001 returns generic 200 without sending email or creating OTP
    const msgCountBefore = transport.sentMessages.length;
    const bootRes = await request(app).post('/api/v1/auth/forgot-password').send({
      userCode: '0001',
    });
    expect(bootRes.status).toBe(200);
    expect(transport.sentMessages.length).toBe(msgCountBefore);

    // 2. Active user recovery
    const code = `05${suffix}`;
    const userHash = await bcrypt.hash('OldPassword!2026', 10);
    const user = await prisma.user.create({
      data: {
        userCode: code,
        fullName: 'Recovery User',
        email: 'recovery@tripsheet.local',
        status: 'active',
        isActivated: true,
        activatedAt: new Date(),
        credential: {
          create: {
            passwordHash: userHash,
            mustChangePassword: false,
            passwordUpdatedAt: new Date(),
          },
        },
      },
    });
    createdUserIds.push(user.id);

    // Create 2 active sessions
    const s1 = await sessionService.createSession({ userId: user.id });
    const s2 = await sessionService.createSession({ userId: user.id });

    const forgotRes = await request(app).post('/api/v1/auth/forgot-password').send({
      userCode: code,
    });
    expect(forgotRes.status).toBe(200);
    const resetOtp = transport.extractOtpFromLastEmail();

    // Cross-purpose (password_reset OTP used on activation endpoint) must fail
    const crossPurpose = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: code,
      otp: resetOtp,
      newPassword: 'ResetStrongPass!2026',
      confirmPassword: 'ResetStrongPass!2026',
    });
    expect(crossPurpose.status).toBe(422);

    // Complete password reset
    const resetRes = await request(app).post('/api/v1/auth/reset-password/complete').send({
      userCode: code,
      otp: resetOtp,
      newPassword: 'ResetStrongPass!2026',
      confirmPassword: 'ResetStrongPass!2026',
    });
    expect(resetRes.status).toBe(200);

    // Both previous sessions must be revoked
    const me1 = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(s1.rawToken)}`);
    const me2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `ts_session=${encodeURIComponent(s2.rawToken)}`);
    expect(me1.status).toBe(401);
    expect(me2.status).toBe(401);

    // Old password rejected, new password accepted
    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      userCode: code,
      password: 'OldPassword!2026',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      userCode: code,
      password: 'ResetStrongPass!2026',
    });
    expect(newLogin.status).toBe(200);
  });

  it('enforces max 5 failed OTP verification attempts', async () => {
    const code = `06${suffix}`;
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', testAdminCookie)
      .set('x-csrf-token', testAdminCsrf)
      .send({
        userCode: code,
        fullName: 'Max Attempt User',
        email: 'attempts@tripsheet.local',
      });
    const userId = createRes.body.data.id;
    createdUserIds.push(userId);
    const realOtp = transport.extractOtpFromLastEmail();
    const wrongOtp = realOtp === '000000' ? '999999' : '000000';

    for (let i = 0; i < 4; i++) {
      const bad = await request(app).post('/api/v1/auth/activation/complete').send({
        userCode: code,
        otp: wrongOtp,
        newPassword: 'ValidPassword!2026',
        confirmPassword: 'ValidPassword!2026',
      });
      expect(bad.status).toBe(422);
    }

    // 5th wrong attempt exhausts challenge
    const fifth = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: code,
      otp: wrongOtp,
      newPassword: 'ValidPassword!2026',
      confirmPassword: 'ValidPassword!2026',
    });
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('OTP_ATTEMPTS_EXHAUSTED');

    // Even real OTP now fails because challenge is invalidated
    const afterExhaust = await request(app).post('/api/v1/auth/activation/complete').send({
      userCode: code,
      otp: realOtp,
      newPassword: 'ValidPassword!2026',
      confirmPassword: 'ValidPassword!2026',
    });
    expect(afterExhaust.status).toBe(422);
  });
});
