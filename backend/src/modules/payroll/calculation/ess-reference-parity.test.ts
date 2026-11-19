import { describe, it, expect } from 'vitest';
import { PayrollCalculationEngine } from './payroll-calculation.engine.js';

describe('Exact ESS Python Reference Comparison', () => {
  const components = [
    { name: 'Basic Pay', type: 'earning' as const, amount: 18000, attendanceDependent: true, includeInGross: true, pfApplicable: true, esiApplicable: true, ptApplicable: true },
    { name: 'HRA', type: 'earning' as const, amount: 4000, attendanceDependent: true, includeInGross: true, pfApplicable: false, esiApplicable: true, ptApplicable: true },
    { name: 'Conveyance Allowance', type: 'earning' as const, amount: 3000, attendanceDependent: false, includeInGross: true, pfApplicable: false, esiApplicable: true, ptApplicable: true },
  ];

  const ptSlabs = [
    { minGross: 0, maxGross: 15000, taxAmount: 0 },
    { minGross: 15001, maxGross: 25000, taxAmount: 150 },
    { minGross: 25001, maxGross: -1, taxAmount: 200 },
  ];

  it('Matches ESS Case 1: Full Attendance (Fresher, Ceiling 15k, PT KA)', () => {
    const res = PayrollCalculationEngine.compute({
      components,
      payableDays: 30,
      lopDays: 0,
      salaryDivisor: 30,
      roundOffMethod: 'Nearest Rupee',
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: true,
        pfCeilingAmount: 15000,
        isFresher: true,
        isExistingPensionMember: false,
        esiEnabled: true,
        ptEnabled: true,
      },
      ptSlabs,
    });

    // Compare with ESS outputs
    expect(res.attendanceAdjustedGross).toBe(25000);
    const conv = res.components.find((c) => c.name === 'Conveyance Allowance');
    expect(conv?.proratedAmount).toBe(3000);
    const basic = res.components.find((c) => c.name === 'Basic Pay');
    expect(basic?.proratedAmount).toBe(18000);
    const hra = res.components.find((c) => c.name === 'HRA');
    expect(hra?.proratedAmount).toBe(4000);

    expect(res.pfGross).toBe(18000);
    expect(res.employeePf).toBe(1800);
    expect(res.employerPf).toBe(1800);
    expect(res.employerPension).toBe(0);
    expect(res.pfAdminCharges).toBe(75);
    expect(res.edli).toBe(75);

    expect(res.esiGross).toBe(25000);
    expect(res.employeeEsi).toBe(0);
    expect(res.employerEsi).toBe(0);

    expect(res.professionalTax).toBe(150);
    // Net: 25000 - 1800 (PF) - 150 (PT) = 23050
    expect(res.netSalary).toBe(23050);
  });

  it('Matches ESS Case 2: Partial Attendance (5 LOP, Existing Pension, Actual Gross, PT KA)', () => {
    const res = PayrollCalculationEngine.compute({
      components,
      payableDays: 25,
      lopDays: 5,
      salaryDivisor: 30,
      roundOffMethod: 'Nearest Rupee',
      statutoryProfile: {
        pfEnabled: true,
        usePfCeiling: false, // Actual gross
        isFresher: false,
        isExistingPensionMember: true,
        esiEnabled: true,
        ptEnabled: true,
      },
      ptSlabs,
    });

    expect(res.attendanceAdjustedGross).toBe(20833);
    const conv = res.components.find((c) => c.name === 'Conveyance Allowance');
    expect(conv?.proratedAmount).toBe(3000);
    const basic = res.components.find((c) => c.name === 'Basic Pay');
    expect(basic?.proratedAmount).toBeCloseTo(14590.64, 1);
    const hra = res.components.find((c) => c.name === 'HRA');
    expect(hra?.proratedAmount).toBeCloseTo(3242.36, 1);

    expect(res.pfGross).toBeCloseTo(14590.64, 1);
    expect(res.employeePf).toBe(1751);
    expect(res.employerPf).toBe(535);
    expect(res.employerPension).toBe(1215);
    expect(res.pfAdminCharges).toBe(73);
    expect(res.edli).toBe(73);

    expect(res.esiGross).toBe(20833);
    expect(res.employeeEsi).toBe(157);
    expect(res.employerEsi).toBe(678);

    expect(res.professionalTax).toBe(150);
    // Net: 20833 - 1751 (PF) - 157 (ESI) - 150 (PT) = 18775
    expect(res.netSalary).toBe(18775);
  });
});
