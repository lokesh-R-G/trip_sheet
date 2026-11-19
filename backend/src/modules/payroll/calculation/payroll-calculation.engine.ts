import { dec } from '../../../shared/decimal/index.js';

export interface ComponentInput {
  id?: string;
  name: string;
  type: 'earning' | 'deduction';
  amount: number | string;
  attendanceDependent?: boolean;
  includeInGross?: boolean;
  pfApplicable?: boolean;
  esiApplicable?: boolean;
  ptApplicable?: boolean;
}

export interface StatutoryProfileInput {
  pfEnabled?: boolean;
  usePfCeiling?: boolean;
  pfCeilingAmount?: number | string | null;
  isFresher?: boolean;
  isExistingPensionMember?: boolean;
  wantsPf?: boolean;
  wantsPension?: boolean;
  esiEnabled?: boolean;
  ptEnabled?: boolean;
  ptState?: string | null;
}

export interface PFRuleConfig {
  pfEnabled: boolean;
  pfCeilingAmount: number; // e.g. 15000 or 25000
  employeePfPercent: number; // 12.0
  employerPfPercent: number; // 3.67
  employerPensionPercent: number; // 8.33
  maxPensionAmount: number; // 1250.0
  edliPercent: number; // 0.5
  processingFeePercent: number; // admin charges, e.g. 0.5
  processingFeeEnabled: boolean;
  defaultMode?: 'Ask During Employee Creation' | 'Always Ceiling' | 'Always Actual Gross';
}

export interface ESIRuleConfig {
  esiEnabled: boolean;
  eligibilityGross: number; // 21000.0
  employeePercent: number; // 0.75
  employerPercent: number; // 3.25
  roundOffRule: 'Ceil' | 'Nearest Rupee' | 'None';
}

export interface PTSlabConfig {
  minGross: number;
  maxGross: number;
  taxAmount: number;
  gender?: string;
}

export interface ProratedComponentResult {
  name: string;
  type: 'earning' | 'deduction';
  originalAmount: number;
  proratedAmount: number;
  attendanceDependent: boolean;
  includeInGross: boolean;
  pfApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
  distributionRatio: number;
}

export interface SalaryCalculationResult {
  salaryDivisor: number;
  payableDays: number;
  lopDays: number;
  fullMonthlyGross: number;
  lopAmount: number;
  attendanceAdjustedGross: number;
  components: ProratedComponentResult[];
  
  // Statutory Base & Contributions
  pfGross: number;
  pfWageBase: number;
  employeePf: number;
  employerPf: number;
  employerPension: number;
  pfAdminCharges: number;
  edli: number;
  totalEmployerPfCost: number;

  esiGross: number;
  employeeEsi: number;
  employerEsi: number;

  professionalTax: number;
  
  totalStatutoryDeductions: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  totalEmploymentCost: number;

  warnings: string[];
}

/**
 * Port of the authoritative ESS/HRMS PayrollCalculationEngine.
 * Implements 100% mathematical parity with:
 * - c:\ess\ess_sample_2\backend\app\payroll\services\payroll_calculation_service.py
 * - c:\ess\ess_sample_2\backend\app\payroll\services\salary_calculation_engine.py
 */
export class PayrollCalculationEngine {
  /**
   * Calculate Monthly Gross after Loss of Pay (LOP) deduction.
   * Daily Salary = Gross / Salary Divisor
   * LOP Amount = Daily Salary * LOP
   * Monthly Gross = max(0, Gross - LOP Amount)
   * Applied configured rounding (Nearest Rupee or Nearest 10).
   */
  public static calculateMonthlyGross(
    gross: number,
    salaryDivisor: number,
    lopDays: number,
    roundOffMethod: 'Nearest Rupee' | 'Nearest 10' | 'None' = 'Nearest Rupee'
  ): { perDaySalary: number; lopAmount: number; monthlyGross: number } {
    if (salaryDivisor <= 0) {
      return { perDaySalary: 0, lopAmount: 0, monthlyGross: 0 };
    }

    const grossDec = dec(gross);
    const divisorDec = dec(salaryDivisor);
    const lopDec = dec(lopDays);

    const perDaySalaryDec = grossDec.div(divisorDec);
    const lopAmountDec = perDaySalaryDec.times(lopDec);
    let monthlyGrossDec = grossDec.minus(lopAmountDec);

    let monthlyGrossNum = monthlyGrossDec.toNumber();
    if (roundOffMethod === 'Nearest Rupee') {
      monthlyGrossNum = Math.round(monthlyGrossNum);
    } else if (roundOffMethod === 'Nearest 10') {
      monthlyGrossNum = Math.round(monthlyGrossNum / 10) * 10;
    }

    monthlyGrossNum = Math.max(0, monthlyGrossNum);
    return {
      perDaySalary: Number(perDaySalaryDec.toFixed(4)),
      lopAmount: Number(lopAmountDec.toFixed(2)),
      monthlyGross: monthlyGrossNum,
    };
  }

  /**
   * Calculate and append distributionRatio (0-1) for attendance-dependent components.
   * Fixed components (attendanceDependent = false) retain ratio 0.
   */
  public static calculateDistributionRatios(components: ComponentInput[]): Array<ComponentInput & { distributionRatio: number }> {
    const totalGross = components
      .filter((c) => (c.includeInGross !== false) && c.type === 'earning')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    const fixedGross = components
      .filter((c) => (c.includeInGross !== false) && c.type === 'earning' && c.attendanceDependent === false)
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    const distributableGross = totalGross - fixedGross;

    return components.map((c) => {
      const isGrossEarning = (c.includeInGross !== false) && c.type === 'earning';
      const isAttendanceDependent = c.attendanceDependent !== false;
      let ratio = 0;
      if (isGrossEarning && isAttendanceDependent) {
        ratio = distributableGross > 0 ? Number(c.amount || 0) / distributableGross : 0;
      }
      return {
        ...c,
        distributionRatio: ratio,
      };
    });
  }

  /**
   * Redistribute monthly gross back into components.
   * Fixed components retain their full amount and are subtracted from the gross first.
   * Remaining gross is then distributed across attendance-dependent components using their stored distributionRatios.
   */
  public static splitSalaryComponents(
    monthlyGross: number,
    componentsWithRatios: Array<ComponentInput & { distributionRatio: number }>
  ): ProratedComponentResult[] {
    let remainingGross = monthlyGross;
    const result: ProratedComponentResult[] = [];

    // First pass: fixed components retain original amount
    for (const c of componentsWithRatios) {
      if (c.includeInGross === false || c.type !== 'earning') {
        continue;
      }
      if (c.attendanceDependent === false) {
        const orig = Number(c.amount || 0);
        remainingGross -= orig;
        result.push({
          name: c.name,
          type: c.type,
          originalAmount: orig,
          proratedAmount: orig,
          attendanceDependent: false,
          includeInGross: true,
          pfApplicable: Boolean(c.pfApplicable),
          esiApplicable: Boolean(c.esiApplicable),
          ptApplicable: Boolean(c.ptApplicable),
          distributionRatio: 0,
        });
      }
    }

    remainingGross = Math.max(0, remainingGross);

    // Second pass: distribute remaining gross to attendance-dependent components
    for (const c of componentsWithRatios) {
      if (c.includeInGross === false || c.type !== 'earning') {
        // Non-gross earning or deduction
        result.push({
          name: c.name,
          type: c.type,
          originalAmount: Number(c.amount || 0),
          proratedAmount: Number(c.amount || 0),
          attendanceDependent: Boolean(c.attendanceDependent),
          includeInGross: Boolean(c.includeInGross),
          pfApplicable: Boolean(c.pfApplicable),
          esiApplicable: Boolean(c.esiApplicable),
          ptApplicable: Boolean(c.ptApplicable),
          distributionRatio: 0,
        });
        continue;
      }

      if (c.attendanceDependent !== false) {
        const prorated = Number((remainingGross * c.distributionRatio).toFixed(2));
        result.push({
          name: c.name,
          type: c.type,
          originalAmount: Number(c.amount || 0),
          proratedAmount: prorated,
          attendanceDependent: true,
          includeInGross: true,
          pfApplicable: Boolean(c.pfApplicable),
          esiApplicable: Boolean(c.esiApplicable),
          ptApplicable: Boolean(c.ptApplicable),
          distributionRatio: c.distributionRatio,
        });
      }
    }

    return result;
  }

  /**
   * PF Gross base: sum of prorated earnings with pfApplicable = true.
   */
  public static calculatePfGross(proratedComponents: ProratedComponentResult[], pfRule?: PFRuleConfig): number {
    if (pfRule && !pfRule.pfEnabled) return 0;
    return proratedComponents
      .filter((c) => c.pfApplicable && c.type === 'earning')
      .reduce((sum, c) => sum + c.proratedAmount, 0);
  }

  /**
   * ESI Gross base: sum of prorated earnings with esiApplicable = true.
   */
  public static calculateEsiGross(proratedComponents: ProratedComponentResult[]): number {
    return proratedComponents
      .filter((c) => c.esiApplicable && c.type === 'earning')
      .reduce((sum, c) => sum + c.proratedAmount, 0);
  }

  /**
   * Calculate PF (Employee PF, Employer PF, Employer Pension/EPS, Admin Charges, EDLI).
   * Matches ESS PayrollCalculationEngine.calculatePf exactly.
   */
  public static calculatePf(
    pfGross: number,
    pfRule: PFRuleConfig,
    statutoryChoice: StatutoryProfileInput
  ): {
    employeePf: number;
    employerPf: number;
    employerPension: number;
    pfAdminCharges: number;
    edli: number;
    epfBase: number;
    edliBase: number;
  } {
    const emptyResult = {
      employeePf: 0,
      employerPf: 0,
      employerPension: 0,
      pfAdminCharges: 0,
      edli: 0,
      epfBase: 0,
      edliBase: 0,
    };

    if (!pfRule.pfEnabled || statutoryChoice.pfEnabled === false) {
      return emptyResult;
    }

    const wantsPf = statutoryChoice.wantsPf !== false;
    const isFresher = statutoryChoice.isFresher !== undefined ? statutoryChoice.isFresher : !statutoryChoice.isExistingPensionMember;
    const isExistingPension = Boolean(statutoryChoice.isExistingPensionMember);
    const useCeiling = Boolean(statutoryChoice.usePfCeiling || pfRule.defaultMode === 'Always Ceiling');

    const ceiling = statutoryChoice.pfCeilingAmount != null ? Number(statutoryChoice.pfCeilingAmount) : pfRule.pfCeilingAmount;
    let employeePfBase = 0;
    let pensionBase = 0;

    if (pfGross <= ceiling) {
      if (isFresher || isExistingPension) {
        employeePfBase = pfGross;
        pensionBase = pfGross;
      } else if (wantsPf) {
        employeePfBase = pfGross;
        pensionBase = statutoryChoice.wantsPension !== false ? pfGross : 0;
      }
    } else {
      if (wantsPf) {
        if (isFresher) {
          employeePfBase = useCeiling ? ceiling : pfGross;
          pensionBase = 0;
        } else if (isExistingPension) {
          employeePfBase = useCeiling ? ceiling : pfGross;
          pensionBase = ceiling;
        } else {
          employeePfBase = useCeiling ? ceiling : pfGross;
          pensionBase = (statutoryChoice.wantsPension !== false) ? ceiling : 0;
        }
      }
    }

    if (employeePfBase <= 0) {
      return emptyResult;
    }

    const employeePf = employeePfBase * (pfRule.employeePfPercent / 100);
    let employerPension = pensionBase * (pfRule.employerPensionPercent / 100);
    if (employerPension > pfRule.maxPensionAmount) {
      employerPension = pfRule.maxPensionAmount;
    }

    // Employer PF receives the remainder
    const employerPf = employeePf - employerPension;

    const edli = employeePfBase * (pfRule.edliPercent / 100);
    let adminCharges = 0;
    if (pfRule.processingFeeEnabled) {
      adminCharges = employeePfBase * (pfRule.processingFeePercent / 100);
    }

    return {
      employeePf: Math.round(employeePf),
      employerPf: Math.round(employerPf),
      employerPension: Math.round(employerPension),
      pfAdminCharges: Math.round(adminCharges),
      edli: Math.round(edli),
      epfBase: employeePfBase,
      edliBase: employeePfBase,
    };
  }

  /**
   * Calculate ESI.
   * Matches ESS PayrollCalculationEngine.calculateEsi.
   */
  public static calculateEsi(
    esiGross: number,
    esiRule: ESIRuleConfig,
    statutoryChoice?: StatutoryProfileInput
  ): { employeeEsi: number; employerEsi: number } {
    if (!esiRule.esiEnabled || (statutoryChoice && statutoryChoice.esiEnabled === false) || esiGross <= 0) {
      return { employeeEsi: 0, employerEsi: 0 };
    }

    if (esiGross > esiRule.eligibilityGross) {
      return { employeeEsi: 0, employerEsi: 0 };
    }

    const empEsi = esiGross * (esiRule.employeePercent / 100);
    const emprEsi = esiGross * (esiRule.employerPercent / 100);

    if (esiRule.roundOffRule === 'Ceil') {
      return {
        employeeEsi: Math.ceil(empEsi),
        employerEsi: Math.ceil(emprEsi),
      };
    } else if (esiRule.roundOffRule === 'Nearest Rupee') {
      return {
        employeeEsi: Math.round(empEsi),
        employerEsi: Math.round(emprEsi),
      };
    }

    return {
      employeeEsi: Number(empEsi.toFixed(2)),
      employerEsi: Number(emprEsi.toFixed(2)),
    };
  }

  /**
   * Calculate Professional Tax based on slabs.
   */
  public static calculateProfessionalTax(gross: number, slabs: PTSlabConfig[], gender = 'Any'): number {
    if (!slabs || slabs.length === 0) return 0;
    const applicable = slabs.filter((s) => !s.gender || s.gender === 'Any' || s.gender === gender);
    applicable.sort((a, b) => a.minGross - b.minGross);

    for (const slab of applicable) {
      if (gross >= slab.minGross && (slab.maxGross === -1 || gross <= slab.maxGross)) {
        return slab.taxAmount;
      }
    }
    return 0;
  }

  /**
   * Full calculation pipeline for a driver.
   */
  public static compute(params: {
    components: ComponentInput[];
    payableDays: number;
    lopDays: number;
    salaryDivisor: number;
    roundOffMethod?: 'Nearest Rupee' | 'Nearest 10' | 'None';
    statutoryProfile?: StatutoryProfileInput;
    pfRule?: PFRuleConfig;
    esiRule?: ESIRuleConfig;
    ptSlabs?: PTSlabConfig[];
    otherDeductions?: number;
  }): SalaryCalculationResult {
    const warnings: string[] = [];
    const divisor = params.salaryDivisor > 0 ? params.salaryDivisor : 30;
    const roundOff = params.roundOffMethod || 'Nearest Rupee';
    const profile = params.statutoryProfile || {};

    const defaultPfRule: PFRuleConfig = {
      pfEnabled: true,
      pfCeilingAmount: 15000, // Central statutory ceiling
      employeePfPercent: 12.0,
      employerPfPercent: 3.67,
      employerPensionPercent: 8.33,
      maxPensionAmount: 1250.0,
      edliPercent: 0.5,
      processingFeePercent: 0.5,
      processingFeeEnabled: true,
    };
    const pfRule = params.pfRule || defaultPfRule;

    // Check ceiling discrepancy
    if (pfRule.pfCeilingAmount !== 15000) {
      warnings.push(`PF Ceiling set to ₹${pfRule.pfCeilingAmount} (differs from standard statutory ceiling ₹15,000). Administrator verification required.`);
    }

    const defaultEsiRule: ESIRuleConfig = {
      esiEnabled: true,
      eligibilityGross: 21000.0,
      employeePercent: 0.75,
      employerPercent: 3.25,
      roundOffRule: 'Ceil',
    };
    const esiRule = params.esiRule || defaultEsiRule;

    // 1. Calculate Full Monthly Gross from earning components included in gross
    const fullMonthlyGross = params.components
      .filter((c) => (c.includeInGross !== false) && c.type === 'earning')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);

    // 2. Calculate LOP and Attendance-Adjusted Monthly Gross
    const { lopAmount, monthlyGross: attendanceAdjustedGross } = this.calculateMonthlyGross(
      fullMonthlyGross,
      divisor,
      params.lopDays,
      roundOff
    );

    // 3. Component Distribution Ratios & Proration
    const componentsWithRatios = this.calculateDistributionRatios(params.components);
    const proratedComponents = this.splitSalaryComponents(attendanceAdjustedGross, componentsWithRatios);

    // 4. Statutory Gross Bases
    const pfGross = this.calculatePfGross(proratedComponents, pfRule);
    const esiGross = this.calculateEsiGross(proratedComponents);

    // 5. Statutory Deductions
    const pfResult = this.calculatePf(pfGross, pfRule, profile);
    const esiResult = this.calculateEsi(esiGross, esiRule, profile);
    const ptAmount = (profile.ptEnabled && params.ptSlabs)
      ? this.calculateProfessionalTax(attendanceAdjustedGross, params.ptSlabs)
      : 0;

    const totalStatutoryDeductions = pfResult.employeePf + esiResult.employeeEsi + ptAmount;
    const otherDeductions = params.otherDeductions || 0;
    const totalDeductions = totalStatutoryDeductions + otherDeductions;
    const netSalary = Math.max(0, attendanceAdjustedGross - totalDeductions);

    const totalEmployerPfCost = pfResult.employerPf + pfResult.employerPension + pfResult.pfAdminCharges + pfResult.edli;
    const totalEmploymentCost = attendanceAdjustedGross + totalEmployerPfCost + esiResult.employerEsi;

    return {
      salaryDivisor: divisor,
      payableDays: params.payableDays,
      lopDays: params.lopDays,
      fullMonthlyGross,
      lopAmount,
      attendanceAdjustedGross,
      components: proratedComponents,
      pfGross,
      pfWageBase: pfResult.epfBase,
      employeePf: pfResult.employeePf,
      employerPf: pfResult.employerPf,
      employerPension: pfResult.employerPension,
      pfAdminCharges: pfResult.pfAdminCharges,
      edli: pfResult.edli,
      totalEmployerPfCost,
      esiGross,
      employeeEsi: esiResult.employeeEsi,
      employerEsi: esiResult.employerEsi,
      professionalTax: ptAmount,
      totalStatutoryDeductions,
      otherDeductions,
      totalDeductions,
      netSalary,
      totalEmploymentCost,
      warnings,
    };
  }
}
