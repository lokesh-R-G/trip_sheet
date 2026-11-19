import { describe, it, expect } from 'vitest';
import { PayrollCalculationEngine } from './payroll-calculation.engine.js';
import { DriverAttendanceAggregator } from './attendance-aggregator.js';

describe('PayrollCalculationEngine ESS Parity & Business Logic', () => {
  it('1. Full-month attendance with Calendar Days divisor (30 days)', () => {
    const components = [
      { name: 'Basic Pay', type: 'earning' as const, amount: 18000, attendanceDependent: true, includeInGross: true, pfApplicable: true, esiApplicable: true },
      { name: 'HRA', type: 'earning' as const, amount: 4000, attendanceDependent: true, includeInGross: true, pfApplicable: false, esiApplicable: true },
      { name: 'Conveyance Allowance', type: 'earning' as const, amount: 3000, attendanceDependent: false, includeInGross: true, pfApplicable: false, esiApplicable: true },
    ];

    const result = PayrollCalculationEngine.compute({
      components,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: true,
        isFresher: true,
        esiEnabled: true,
      },
      pfRule: {
        pfEnabled: true,
        pfCeilingAmount: 15000,
        employeePfPercent: 12,
        employerPfPercent: 3.67,
        employerPensionPercent: 8.33,
        maxPensionAmount: 1250,
        edliPercent: 0.5,
        processingFeePercent: 0.5,
        processingFeeEnabled: true,
      },
      esiRule: {
        esiEnabled: true,
        eligibilityGross: 21000,
        employeePercent: 0.75,
        employerPercent: 3.25,
        roundOffRule: 'Ceil',
      },
    });

    expect(result.fullMonthlyGross).toBe(25000);
    expect(result.lopAmount).toBe(0);
    expect(result.attendanceAdjustedGross).toBe(25000);

    // Fixed component retained full amount
    const conv = result.components.find((c) => c.name === 'Conveyance Allowance');
    expect(conv?.proratedAmount).toBe(3000);

    // PF Gross is Basic Pay = 18000
    expect(result.pfGross).toBe(18000);
    // Ceiling applied: pfWageBase capped at 15000
    expect(result.pfWageBase).toBe(15000);
    // Employee PF = 12% of 15000 = 1800
    expect(result.employeePf).toBe(1800);
    // Fresher with ceiling > 15000 has pension base = 0, so Employer PF = 1800, Pension = 0
    expect(result.employerPf).toBe(1800);
    expect(result.employerPension).toBe(0);

    // ESI Gross is 25000 > eligibilityGross 21000 => 0
    expect(result.employeeEsi).toBe(0);
    expect(result.employerEsi).toBe(0);

    // Net Salary = 25000 - 1800 = 23200
    expect(result.netSalary).toBe(23200);
  });

  it('2. Partial attendance with LOP and non-proration of fixed allowances', () => {
    const components = [
      { name: 'Basic Pay', type: 'earning' as const, amount: 18000, attendanceDependent: true, includeInGross: true, pfApplicable: true, esiApplicable: true },
      { name: 'HRA', type: 'earning' as const, amount: 4000, attendanceDependent: true, includeInGross: true, pfApplicable: false, esiApplicable: true },
      { name: 'Conveyance Allowance', type: 'earning' as const, amount: 3000, attendanceDependent: false, includeInGross: true, pfApplicable: false, esiApplicable: true },
    ];

    // 5 days LOP in a 30-day month
    const result = PayrollCalculationEngine.compute({
      components,
      payableDays: 25,
      lopDays: 5,
      salaryDivisor: 30,
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: false, // Actual gross
        isExistingPensionMember: true,
      },
    });

    // Daily salary = 25000 / 30 = 833.3333
    // LOP = 833.3333 * 5 = 4166.67
    // Monthly gross = 25000 - 4166.67 = 20833.33 => rounded nearest rupee = 20833
    expect(result.attendanceAdjustedGross).toBe(20833);

    // Fixed allowance stays 3000
    const conv = result.components.find((c) => c.name === 'Conveyance Allowance');
    expect(conv?.proratedAmount).toBe(3000);

    // Remaining gross to distribute = 20833 - 3000 = 17833
    // Distributable base = 18000 + 4000 = 22000
    // Basic ratio = 18000 / 22000 = 0.818181...
    // Basic prorated = 17833 * (18/22) = 14590.64
    const basic = result.components.find((c) => c.name === 'Basic Pay');
    expect(basic?.proratedAmount).toBeCloseTo(14590.64, 1);

    // PF gross is basic prorated = ~14590.64 <= 15000
    expect(result.pfGross).toBeCloseTo(14590.64, 1);
    // Employee PF = 12% of 14590.64 = ~1751
    expect(result.employeePf).toBe(Math.round(14590.64 * 0.12));

    // ESI: Adjusted gross is 20833 <= 21000 eligibilityGross! ESI is eligible now!
    expect(result.esiGross).toBe(20833);
    // Employee ESI: 0.75% of 20833 = 156.2475 => Ceil rule = 157
    expect(result.employeeEsi).toBe(157);
    // Employer ESI: 3.25% of 20833 = 677.0725 => Ceil rule = 678
    expect(result.employerEsi).toBe(678);
  });

  it('3. Attendance Aggregation: handles present, absent, half_day, rest_day, paid/unpaid leave', () => {
    const records = [
      { attendanceDate: '2026-10-01', status: 'present' },
      { attendanceDate: '2026-10-02', status: 'present' },
      { attendanceDate: '2026-10-03', status: 'half_day' },
      { attendanceDate: '2026-10-04', status: 'rest_day' }, // authorized weekly rest
      { attendanceDate: '2026-10-05', status: 'absent' },
      { attendanceDate: '2026-10-06', status: 'on_leave', leaveClassification: 'PAID_LEAVE' },
      { attendanceDate: '2026-10-07', status: 'on_leave', leaveClassification: 'UNPAID_LEAVE' },
    ];

    const agg = DriverAttendanceAggregator.aggregate('2026-10', records);
    expect(agg.presentDays).toBe(2);
    expect(agg.halfDays).toBe(1);
    expect(agg.restDays).toBe(1);
    expect(agg.paidLeaveDays).toBe(1);
    expect(agg.unpaidLeaveDays).toBe(1);
    expect(agg.absentDays).toBe(1);

    // Payable days = 2 (present) + 0.5 (half) + 1 (rest) + 1 (paid leave) = 4.5
    expect(agg.payableDays).toBe(4.5);
  });
});
