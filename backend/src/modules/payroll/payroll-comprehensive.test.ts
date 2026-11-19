import { describe, it, expect } from 'vitest';
import { PayrollCalculationEngine } from './calculation/payroll-calculation.engine.js';
import { DriverAttendanceAggregator } from './calculation/attendance-aggregator.js';

describe('Comprehensive Attendance-Based Payroll & Statutory Deduction Tests', () => {
  const standardComponents = [
    { name: 'Basic Pay', type: 'earning' as const, amount: 18000, attendanceDependent: true, includeInGross: true, pfApplicable: true, esiApplicable: true, ptApplicable: true },
    { name: 'House Rent Allowance (HRA)', type: 'earning' as const, amount: 4000, attendanceDependent: true, includeInGross: true, pfApplicable: false, esiApplicable: true, ptApplicable: true },
    { name: 'Conveyance Allowance', type: 'earning' as const, amount: 3000, attendanceDependent: false, includeInGross: true, pfApplicable: false, esiApplicable: true, ptApplicable: true },
  ];

  it('1. Full-month attendance with calendar days vs 30 days divisor', () => {
    // 31 days month (October)
    const octResult = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 31,
      lopDays: 0,
      salaryDivisor: 31,
    });
    expect(octResult.attendanceAdjustedGross).toBe(25000);
    expect(octResult.lopAmount).toBe(0);

    // 28 days month (February)
    const febResult = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 28,
      lopDays: 0,
      salaryDivisor: 28,
    });
    expect(febResult.attendanceAdjustedGross).toBe(25000);
    expect(febResult.lopAmount).toBe(0);
  });

  it('2. Partial attendance with half days and paid/unpaid leaves', () => {
    const attendanceRecords = [
      { attendanceDate: '2026-10-01', status: 'present' },
      { attendanceDate: '2026-10-02', status: 'present' },
      { attendanceDate: '2026-10-03', status: 'half_day' }, // 0.5 payable, 0.5 LOP
      { attendanceDate: '2026-10-04', status: 'rest_day' }, // 1.0 payable, 0.0 LOP
      { attendanceDate: '2026-10-05', status: 'on_leave', leaveClassification: 'PAID_LEAVE' }, // 1.0 payable, 0.0 LOP
      { attendanceDate: '2026-10-06', status: 'on_leave', leaveClassification: 'UNPAID_LEAVE' }, // 0.0 payable, 1.0 LOP
      { attendanceDate: '2026-10-07', status: 'absent' }, // 0.0 payable, 1.0 LOP
    ];

    const agg = DriverAttendanceAggregator.aggregate('2026-10', attendanceRecords);
    expect(agg.payableDays).toBe(4.5);
    // Explicit recorded LOP = 0.5 (half_day) + 1.0 (unpaid) + 1.0 (absent) = 2.5
    // Plus unrecorded days in 31-day month = 24 => total LOP = 26.5
    expect(agg.lopDays).toBe(26.5);
  });

  it('3. Fixed salary components are NOT prorated during LOP', () => {
    const result = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 15,
      lopDays: 15,
      salaryDivisor: 30,
    });

    // 50% LOP => gross is 25000 - 12500 = 12500
    expect(result.attendanceAdjustedGross).toBe(12500);

    const conv = result.components.find((c) => c.name === 'Conveyance Allowance');
    // Conveyance remains 3000
    expect(conv?.proratedAmount).toBe(3000);

    // Remaining 9500 is split between Basic (18/22) and HRA (4/22)
    const basic = result.components.find((c) => c.name === 'Basic Pay');
    const hra = result.components.find((c) => c.name === 'House Rent Allowance (HRA)');

    expect(basic?.proratedAmount).toBeCloseTo(9500 * (18 / 22), 1);
    expect(hra?.proratedAmount).toBeCloseTo(9500 * (4 / 22), 1);
    expect((basic?.proratedAmount || 0) + (hra?.proratedAmount || 0)).toBeCloseTo(9500, 1);
  });

  it('4. PF ceiling vs Actual gross and EPS allocation logic', () => {
    // Case A: Fresher with ceiling 15000
    const resA = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: true,
        isFresher: true,
      },
    });
    expect(resA.pfWageBase).toBe(15000);
    expect(resA.employeePf).toBe(1800);
    expect(resA.employerPension).toBe(0); // Fresher ceiling > 15000 => 0 EPS base in ESS engine
    expect(resA.employerPf).toBe(1800);

    // Case B: Existing Pension member with actual gross (e.g. 18000)
    const resB = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: false, // Actual gross
        isExistingPensionMember: true,
      },
    });
    expect(resB.pfWageBase).toBe(18000);
    // Employee PF = 12% of 18000 = 2160
    expect(resB.employeePf).toBe(2160);
    // Employer EPS = 8.33% of 15000 (1249.5, capped at maxPensionAmount 1250) = 1250 rounded
    expect(resB.employerPension).toBe(1250);
    // In ESS engine: employer_pf = round(2160 - 1249.5) = round(910.5) = 911
    expect(resB.employerPf).toBe(911);
  });

  it('5. ESI ceiling eligibility check (threshold 21,000)', () => {
    // Gross = 25000 > 21000 => Not eligible
    const highGross = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
    });
    expect(highGross.employeeEsi).toBe(0);
    expect(highGross.employerEsi).toBe(0);

    // Gross = 18000 <= 21000 => Eligible
    const lowGross = PayrollCalculationEngine.compute({
      components: [
        { name: 'Basic Pay', type: 'earning', amount: 14000, attendanceDependent: true, includeInGross: true, esiApplicable: true },
        { name: 'HRA', type: 'earning', amount: 4000, attendanceDependent: true, includeInGross: true, esiApplicable: true },
      ],
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
    });
    expect(lowGross.esiGross).toBe(18000);
    // Employee ESI: 0.75% of 18000 = 135
    expect(lowGross.employeeEsi).toBe(135);
    // Employer ESI: 3.25% of 18000 = 585
    expect(lowGross.employerEsi).toBe(585);
  });

  it('6. Professional Tax state slabs evaluation', () => {
    const ptSlabs = [
      { minGross: 0, maxGross: 15000, taxAmount: 0 },
      { minGross: 15001, maxGross: 25000, taxAmount: 150 },
      { minGross: 25001, maxGross: -1, taxAmount: 200 },
    ];

    const res = PayrollCalculationEngine.compute({
      components: standardComponents,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
      statutoryProfile: {
        ptEnabled: true,
        ptState: 'Karnataka',
      },
      ptSlabs,
    });

    // Gross is 25000 => slab 15001 - 25000 => 150
    expect(res.professionalTax).toBe(150);
    expect(res.totalStatutoryDeductions).toBe(res.employeePf + res.employeeEsi + 150);
  });
});
