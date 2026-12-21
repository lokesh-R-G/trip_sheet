import bcrypt from 'bcryptjs';
import request from 'supertest';
import { Express } from 'express';
import { prisma } from '../shared/database/prisma.js';
import { sessionService } from '../modules/sessions/session.service.js';
import { seedSecuritySettings } from '../../../scripts/seed-security-settings.js';
import { seedRbacFoundation } from '../../../scripts/seed-rbac.js';

export interface TestAdminAuth {
  userId: string;
  cookie: string;
  csrf: string;
  cleanup: () => Promise<void>;
}

export async function createTestSuperAdminAuth(prefix = '94'): Promise<TestAdminAuth> {
  await seedSecuritySettings(prisma);
  await seedRbacFoundation(prisma);

  const suffix = `${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
  const userCode = `${prefix}${suffix}`.slice(0, 8);
  const hash = await bcrypt.hash('TestFixture!2026', 8);

  const user = await prisma.user.create({
    data: {
      userCode,
      fullName: `Test Super Admin ${userCode}`,
      email: `test-${userCode}@tripsheet.local`,
      status: 'active',
      isActivated: true,
      activatedAt: new Date(),
      isBootstrapAdmin: false,
      credential: {
        create: {
          passwordHash: hash,
          mustChangePassword: false,
          passwordUpdatedAt: new Date(),
        },
      },
    },
  });

  const superRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
  await prisma.userRole.create({
    data: {
      userId: user.id,
      roleId: superRole.id,
      isActive: true,
      reason: 'Automated test fixture',
    },
  });

  const { rawToken } = await sessionService.createSession({ userId: user.id });
  const csrf = `test-csrf-${userCode}-123456`;
  const cookie = `ts_session=${encodeURIComponent(rawToken)}; ts_csrf=${csrf}`;

  return {
    userId: user.id,
    cookie,
    csrf,
    cleanup: async () => {
      await prisma.userRole.deleteMany({ where: { userId: user.id } });
      await prisma.userSession.deleteMany({ where: { userId: user.id } });
      await prisma.userCredential.deleteMany({ where: { userId: user.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
    },
  };
}

export function makeAuthedRequest(app: Express, getAuth: () => TestAdminAuth) {
  return {
    get: (url: string) => request(app).get(url).set('Cookie', getAuth().cookie),
    post: (url: string) => {
      const a = getAuth();
      return request(app).post(url).set('Cookie', a.cookie).set('x-csrf-token', a.csrf);
    },
    put: (url: string) => {
      const a = getAuth();
      return request(app).put(url).set('Cookie', a.cookie).set('x-csrf-token', a.csrf);
    },
    patch: (url: string) => {
      const a = getAuth();
      return request(app).patch(url).set('Cookie', a.cookie).set('x-csrf-token', a.csrf);
    },
    delete: (url: string) => {
      const a = getAuth();
      return request(app).delete(url).set('Cookie', a.cookie).set('x-csrf-token', a.csrf);
    },
  };
}
