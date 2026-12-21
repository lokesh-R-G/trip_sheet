import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../../app.js';
import { prisma } from '../../shared/database/prisma.js';
import { createTestSuperAdminAuth, makeAuthedRequest, TestAdminAuth } from '../../test-helpers/auth-fixture.js';

describe('Driver Attendance-Based Payroll Integration Tests (Parity & Workflow)', () => {
  let adminAuth: TestAdminAuth;
  const authed = makeAuthedRequest(app, () => adminAuth);
  let driver1Id: string;
  let driver2Id: string;
  let structureId: string;

  beforeAll(async () => {
    adminAuth = await createTestSuperAdminAuth('89');
    // Clean up any previous test runs for 2026-11
    const oldRun = await prisma.payrollRun.findUnique({ where: { month: '2026-11' } });
    if (oldRun) {
      await prisma.payrollLineItem.deleteMany({
        where: { payrollRecord: { payrollRunId: oldRun.id } },
      });
      await prisma.payrollRecord.deleteMany({
        where: { payrollRunId: oldRun.id },
      });
      await prisma.payrollRun.delete({ where: { id: oldRun.id } });
    }

    // 1. Get or create test drivers
    const drivers = await prisma.driver.findMany({ take: 2, where: { status: 'active' } });
    driver1Id = drivers[0].id;
    driver2Id = drivers[1].id;

    // 2. Create an authoritative salary structure with explicit component classifications
    const structure = await prisma.salaryStructure.create({
      data: {
        name: 'Fleet Commercial Pilot Grade A',
        code: `TEST-STRUCT-${Date.now()}`,
        effectiveDate: new Date('2026-01-01'),
        components: {
          create: [
            {
              name: 'Basic Pay',
              category: 'basic',
              type: 'earning',
              calculationType: 'fixed',
              amountOrPercentage: '18000.00',
              attendanceDependent: true,
              includeInGross: true,
              pfApplicable: true,
              esiApplicable: true,
              ptApplicable: true,
            },
            {
              name: 'House Rent Allowance (HRA)',
              category: 'allowance',
              type: 'earning',
              calculationType: 'fixed',
              amountOrPercentage: '4000.00',
              attendanceDependent: true,
              includeInGross: true,
              pfApplicable: false,
              esiApplicable: true,
              ptApplicable: true,
            },
            {
              name: 'Conveyance & Uniform Allowance',
              category: 'allowance',
              type: 'earning',
              calculationType: 'fixed',
              amountOrPercentage: '3000.00',
              attendanceDependent: false, // FIXED ALLOWANCE - NOT PRORATED
              includeInGross: true,
              pfApplicable: false,
              esiApplicable: true,
              ptApplicable: true,
            },
          ],
        },
      },
      include: { components: true },
    });
    structureId = structure.id;

    // Assign to driver 1 and 2
    await prisma.driverSalaryAssignment.createMany({
      data: [
        {
          driverId: driver1Id,
          salaryStructureId: structureId,
          effectiveFrom: new Date('2026-01-01'),
          status: 'active',
        },
        {
          driverId: driver2Id,
          salaryStructureId: structureId,
          effectiveFrom: new Date('2026-01-01'),
          status: 'active',
        },
      ],
    });

    // Setup Statutory Profiles
    await prisma.driverStatutoryProfile.upsert({
      where: { driverId: driver1Id },
      create: {
        driverId: driver1Id,
        pfEnabled: true,
        usePfCeiling: true,
        pfCeilingAmount: 15000,
        isFresher: true,
        esiEnabled: true,
      },
      update: {
        pfEnabled: true,
        usePfCeiling: true,
        pfCeilingAmount: 15000,
        isFresher: true,
        esiEnabled: true,
      },
    });

    await prisma.driverStatutoryProfile.upsert({
      where: { driverId: driver2Id },
      create: {
        driverId: driver2Id,
        pfEnabled: true,
        usePfCeiling: false, // Actual gross mode
        isExistingPensionMember: true,
        esiEnabled: true,
      },
      update: {
        pfEnabled: true,
        usePfCeiling: false,
        isExistingPensionMember: true,
        esiEnabled: true,
      },
    });

    // Setup attendance for Month 2026-11
    // Driver 1: Full Attendance (30 days in Nov)
    // Driver 2: 24 present, 2 half days (= 1.0 day), 4 unpaid leave days => LOP = 5 days, payable = 25 days
    await prisma.driverAttendance.deleteMany({
      where: {
        driverId: { in: [driver1Id, driver2Id] },
        attendanceDate: {
          gte: new Date('2026-11-01'),
          lte: new Date('2026-11-30'),
        },
      },
    });

    const d1Attendances: any[] = [];
    for (let day = 1; day <= 30; day++) {
      const dayStr = day < 10 ? `0${day}` : `${day}`;
      d1Attendances.push({
        driverId: driver1Id,
        attendanceDate: new Date(`2026-11-${dayStr}`),
        status: day % 7 === 0 ? 'rest_day' : 'present',
        source: 'MANUAL',
        markedBy: 'test-admin',
      });
    }
    await prisma.driverAttendance.createMany({ data: d1Attendances });

    const d2Attendances: any[] = [];
    for (let day = 1; day <= 30; day++) {
      const dayStr = day < 10 ? `0${day}` : `${day}`;
      let status = 'present';
      let leaveClassification: string | null = null;
      if (day <= 4) {
        status = 'on_leave';
        leaveClassification = 'UNPAID_LEAVE'; // 4 days unpaid
      } else if (day === 5 || day === 6) {
        status = 'half_day'; // 2 half days = 1 LOP
      } else if (day % 7 === 0) {
        status = 'rest_day';
      }
      d2Attendances.push({
        driverId: driver2Id,
        attendanceDate: new Date(`2026-11-${dayStr}`),
        status,
        leaveClassification,
        source: 'MANUAL',
        markedBy: 'test-admin',
      });
    }
    await prisma.driverAttendance.createMany({ data: d2Attendances });
  });

  it('1. GET & PUT /api/v1/drivers/:driverId/statutory-profile updates driver profile with audit event', async () => {
    const getRes = await authed.get(`/api/v1/drivers/${driver1Id}/statutory-profile`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.success).toBe(true);
    expect(getRes.body.data.pfEnabled).toBe(true);

    const putRes = await authed
      .put(`/api/v1/drivers/${driver1Id}/statutory-profile`)
      .set('x-actor-id', 'hr-manager')
      .send({
        pfEnabled: true,
        usePfCeiling: true,
        pfCeilingAmount: 15000,
        uanNumber: 'UAN1002938475',
        esiNumber: 'ESI9988776655',
        reason: 'Statutory compliance verification for FY2026',
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.uanNumber).toBe('UAN1002938475');
    expect(putRes.body.data.esiNumber).toBe('ESI9988776655');

    // Verify audit log
    const auditLogs = await prisma.auditLog.findMany({
      where: { entityType: 'DriverStatutoryProfile', entityId: putRes.body.data.id },
    });
    expect(auditLogs.length).toBeGreaterThan(0);
    expect(auditLogs[0].action).toBe('STATUTORY_PROFILE_UPDATED');
  });

  it('2. POST /api/v1/payroll/generate runs ESS salary calculation engine with attendance and proration', async () => {
    const genRes = await authed
      .post('/api/v1/payroll/generate')
      .set('x-actor-id', 'payroll-admin')
      .send({
        month: '2026-11',
        calculationMethod: 'Fixed 30 Days',
        roundOffMethod: 'Nearest Rupee',
        pfCeilingAmount: 15000,
      });

    if (genRes.status !== 201) {
      console.error('GEN RES ERROR:', genRes.body);
    }
    expect(genRes.status).toBe(201);
    expect(genRes.body.success).toBe(true);
    const run = genRes.body.data;
    expect(run.month).toBe('2026-11');
    expect(run.status).toBe('draft');

    // Find record for driver 1 (full attendance)
    const d1Record = run.records.find((r: any) => r.driverId === driver1Id);
    expect(d1Record).toBeDefined();
    expect(Number(d1Record.payableDays)).toBe(30);
    expect(Number(d1Record.lopDays)).toBe(0);
    expect(Number(d1Record.grossEarnings)).toBe(25000);
    expect(Number(d1Record.basicSalary)).toBe(18000);
    expect(Number(d1Record.hra)).toBe(4000);
    expect(Number(d1Record.otherAllowances)).toBe(3000);
    expect(Number(d1Record.pfGross)).toBe(18000);
    // Ceiling applied: 12% of 15000 = 1800
    expect(Number(d1Record.employeePf)).toBe(1800);
    expect(Number(d1Record.employeeEsi)).toBe(0); // 25000 > 21000 eligibility
    expect(Number(d1Record.netPayable)).toBe(23200);

    // Find record for driver 2 (25 payable days, 5 LOP)
    const d2Record = run.records.find((r: any) => r.driverId === driver2Id);
    expect(d2Record).toBeDefined();
    expect(Number(d2Record.payableDays)).toBe(25);
    expect(Number(d2Record.lopDays)).toBe(5);
    // 25000 - (25000/30 * 5) = 20833
    expect(Number(d2Record.grossEarnings)).toBe(20833);
    // Fixed allowance was NOT prorated
    expect(Number(d2Record.otherAllowances)).toBe(3000);
    // ESI gross <= 21000 => ESI is calculated
    expect(Number(d2Record.employeeEsi)).toBe(157);
  });

  it('3. Prevents payroll finalization if records are unapproved, then allows finalization once approved', async () => {
    const getRes = await authed.get('/api/v1/payroll/month/2026-11');
    const run = getRes.body.data;
    expect(run).toBeDefined();

    // Attempt to finalize while records are 'pending'
    const failFinalize = await authed
      .post(`/api/v1/payroll/${run.id}/finalize`)
      .set('x-actor-id', 'cfo');

    expect(failFinalize.status).toBe(500); // Throws Error: pending approval

    // Approve each driver's record
    for (const rec of run.records) {
      const appRes = await authed
        .post(`/api/v1/payroll/records/${rec.id}/approve`)
        .set('x-actor-id', 'payroll-manager')
        .send({ notes: 'Verified attendance and calculations' });
      expect(appRes.status).toBe(200);
    }

    // Now finalize run
    const successFinalize = await authed
      .post(`/api/v1/payroll/${run.id}/finalize`)
      .set('x-actor-id', 'cfo');

    expect(successFinalize.status).toBe(200);
    expect(successFinalize.body.data.status).toBe('finalized');
    expect(successFinalize.body.data.finalizedBy).toContain(adminAuth.userId);

    // Verify recalculation / overwrite is blocked once finalized
    const blockRegenerate = await authed
      .post('/api/v1/payroll/generate')
      .set('x-actor-id', 'payroll-admin')
      .send({ month: '2026-11' });

    expect(blockRegenerate.status).toBe(500); // Sealed and finalized
  });
});
