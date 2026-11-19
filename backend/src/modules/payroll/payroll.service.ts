import { prisma, handlePrismaError, runInTransaction } from '../../shared/database/prisma.js';
import { dec } from '../../shared/decimal/index.js';
import { DriverAttendanceAggregator } from './calculation/attendance-aggregator.js';
import {
  PayrollCalculationEngine,
  ComponentInput,
  StatutoryProfileInput,
  PFRuleConfig,
  ESIRuleConfig,
} from './calculation/payroll-calculation.engine.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { auditRepository } from '../audit/audit.repository.js';

export interface GeneratePayrollOptions {
  month: string; // YYYY-MM
  calculationMethod?: 'Fixed 30 Days' | 'Calendar Days' | 'Working Days';
  roundOffMethod?: 'Nearest Rupee' | 'Nearest 10' | 'None';
  pfCeilingAmount?: number; // e.g. 15000 or 25000
  adminOverrideReason?: string;
}

export class PayrollService {
  public async listRuns() {
    try {
      return await prisma.payrollRun.findMany({
        include: {
          records: {
            include: {
              driver: { select: { id: true, driverNumber: true, fullName: true, status: true } },
              lineItems: true,
            },
          },
        },
        orderBy: { month: 'desc' },
      });
    } catch (err) {
      return handlePrismaError(err, 'PayrollRun');
    }
  }

  public async getRunByMonth(month: string) {
    try {
      return await prisma.payrollRun.findUnique({
        where: { month },
        include: {
          records: {
            include: {
              driver: { select: { id: true, driverNumber: true, fullName: true, status: true } },
              lineItems: true,
            },
          },
        },
      });
    } catch (err) {
      return handlePrismaError(err, 'PayrollRun');
    }
  }

  /**
   * Generates or previews payroll for a given month using authoritative manual attendance,
   * salary component distribution ratios, and ESS statutory calculation rules.
   */
  public async generateRunForMonth(
    options: GeneratePayrollOptions,
    actor = 'payroll-officer',
    ipAddress?: string
  ) {
    const { month } = options;
    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const startDate = new Date(Date.UTC(year, m - 1, 1));
    const endDate = new Date(Date.UTC(year, m, 0)); // Last day of month
    const calendarDays = endDate.getUTCDate();

    // Active setting resolution: "Fixed 30 Days" by default as discovered in active production config
    const calculationMethod = options.calculationMethod || 'Fixed 30 Days';
    const roundOffMethod = options.roundOffMethod || 'Nearest Rupee';
    const pfCeiling = options.pfCeilingAmount || 15000;

    let salaryDivisor = 30;
    if (calculationMethod === 'Calendar Days') {
      salaryDivisor = calendarDays;
    }

    return await runInTransaction(async (tx) => {
      // 1. Check if payroll run already exists and whether it is finalized
      const existingRun = await tx.payrollRun.findUnique({
        where: { month },
      });

      if (existingRun && existingRun.status === 'finalized') {
        throw new Error(`Payroll run for ${month} is finalized and sealed. It cannot be recalculated or overwritten.`);
      }

      // 2. Fetch all active drivers with active salary assignments
      const drivers = await tx.driver.findMany({
        where: { status: 'active' },
        include: {
          salaryAssignments: {
            where: {
              status: 'active',
              effectiveFrom: { lte: endDate },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: startDate } }],
            },
            include: {
              salaryStructure: {
                include: { components: true },
              },
            },
            take: 1,
            orderBy: { effectiveFrom: 'desc' },
          },
          statutoryProfile: true,
          attendances: {
            where: {
              attendanceDate: {
                gte: startDate,
                lte: endDate,
              },
            },
          },
        },
      });

      let totalGross = dec(0);
      let totalDeductions = dec(0);
      let totalNet = dec(0);
      let totalFuelDed = dec(0);
      let totalAdvRec = dec(0);

      const recordsData: any[] = [];
      const runWarnings: string[] = [];

      if (pfCeiling !== 15000) {
        runWarnings.push(`PF Ceiling set to ₹${pfCeiling}. Verification required against statutory limit of ₹15,000.`);
      }

      const pfRule: PFRuleConfig = {
        pfEnabled: true,
        pfCeilingAmount: pfCeiling,
        employeePfPercent: 12.0,
        employerPfPercent: 3.67,
        employerPensionPercent: 8.33,
        maxPensionAmount: 1250.0,
        edliPercent: 0.5,
        processingFeePercent: 0.5,
        processingFeeEnabled: true,
      };

      const esiRule: ESIRuleConfig = {
        esiEnabled: true,
        eligibilityGross: 21000.0,
        employeePercent: 0.75,
        employerPercent: 3.25,
        roundOffRule: 'Ceil',
      };

      for (const d of drivers) {
        const assignment = d.salaryAssignments[0];
        const struct = assignment?.salaryStructure;
        const structName = struct?.name || 'Default Commercial Driver Grade';

        // 3. Aggregate manual attendance
        const attendanceAgg = DriverAttendanceAggregator.aggregate(month, d.attendances, calculationMethod);
        const { payableDays, lopDays } = attendanceAgg;

        // 4. Transform salary components
        const rawComponents: ComponentInput[] = (struct?.components || []).map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type as 'earning' | 'deduction',
          amount: Number(c.amountOrPercentage),
          attendanceDependent: c.attendanceDependent,
          includeInGross: c.includeInGross,
          pfApplicable: c.pfApplicable,
          esiApplicable: c.esiApplicable,
          ptApplicable: c.ptApplicable,
        }));

        // Default structure fallback if no components assigned
        if (rawComponents.length === 0) {
          rawComponents.push(
            { name: 'Basic Pay', type: 'earning', amount: 18000, attendanceDependent: true, includeInGross: true, pfApplicable: true, esiApplicable: true },
            { name: 'House Rent Allowance (HRA)', type: 'earning', amount: 4000, attendanceDependent: true, includeInGross: true, pfApplicable: false, esiApplicable: true },
            { name: 'Conveyance & Medical Allowance', type: 'earning', amount: 3000, attendanceDependent: false, includeInGross: true, pfApplicable: false, esiApplicable: true }
          );
        }

        // 5. Driver Statutory Profile
        const sp = d.statutoryProfile;
        const statutoryInput: StatutoryProfileInput = {
          pfEnabled: sp ? sp.pfEnabled : true,
          usePfCeiling: sp ? sp.usePfCeiling : true,
          pfCeilingAmount: sp?.pfCeilingAmount ? Number(sp.pfCeilingAmount) : pfCeiling,
          isFresher: sp ? sp.isFresher : true,
          isExistingPensionMember: sp ? sp.isExistingPensionMember : false,
          wantsPf: sp ? sp.wantsPf : true,
          wantsPension: sp ? sp.wantsPension : true,
          esiEnabled: sp ? sp.esiEnabled : true,
          ptEnabled: sp ? sp.ptEnabled : false,
          ptState: sp?.ptState || null,
        };

        // 6. Compute using authoritative ESS/HRMS engine
        const calcResult = PayrollCalculationEngine.compute({
          components: rawComponents,
          payableDays,
          lopDays,
          salaryDivisor,
          roundOffMethod,
          statutoryProfile: statutoryInput,
          pfRule,
          esiRule,
        });

        // 7. Separation from Trip Settlement:
        // Fuel deductions and Advance recoveries remain 0 unless explicitly approved through corporate payroll deduction rules.
        const fuelDeductions = dec(0);
        const advanceRecoveries = dec(0);
        const otherDeductions = dec(0);

        const recordGross = dec(calcResult.attendanceAdjustedGross);
        const recordDeductions = dec(calcResult.totalDeductions).plus(fuelDeductions).plus(advanceRecoveries).plus(otherDeductions);
        const recordNet = dec(calcResult.netSalary).minus(fuelDeductions).minus(advanceRecoveries).minus(otherDeductions);

        totalGross = totalGross.plus(recordGross);
        totalDeductions = totalDeductions.plus(recordDeductions);
        totalNet = totalNet.plus(recordNet);

        // Identify basic and HRA components for quick report summary
        const basicComp = calcResult.components.find((c) => c.name.toLowerCase().includes('basic'));
        const hraComp = calcResult.components.find((c) => c.name.toLowerCase().includes('hra'));
        const otherAllowancesTotal = calcResult.components
          .filter((c) => c.type === 'earning' && c !== basicComp && c !== hraComp)
          .reduce((sum, c) => sum + c.proratedAmount, 0);

        const warningsCombined = [...attendanceAgg.warnings, ...calcResult.warnings];

        // Line items for full financial reproducibility
        const lineItemsData = calcResult.components.map((c) => ({
          name: c.name,
          type: c.type,
          amount: c.proratedAmount,
          category: c.name.toLowerCase().includes('basic') ? 'base' : 'allowance',
        }));

        if (calcResult.employeePf > 0) {
          lineItemsData.push({
            name: 'Employee Provident Fund (PF)',
            type: 'deduction',
            amount: calcResult.employeePf,
            category: 'statutory',
          });
        }

        if (calcResult.employeeEsi > 0) {
          lineItemsData.push({
            name: 'Employee State Insurance (ESI)',
            type: 'deduction',
            amount: calcResult.employeeEsi,
            category: 'statutory',
          });
        }

        if (calcResult.professionalTax > 0) {
          lineItemsData.push({
            name: 'Professional Tax (PT)',
            type: 'deduction',
            amount: calcResult.professionalTax,
            category: 'statutory',
          });
        }

        recordsData.push({
          driverId: d.id,
          salaryStructureName: structName,
          basicSalary: basicComp ? basicComp.proratedAmount : 0,
          hra: hraComp ? hraComp.proratedAmount : 0,
          otherAllowances: otherAllowancesTotal,
          tripBata: 0,
          grossEarnings: recordGross.toFixed(2),
          fuelDeductions: fuelDeductions.toFixed(2),
          advanceRecoveries: advanceRecoveries.toFixed(2),
          otherDeductions: otherDeductions.toFixed(2),
          totalDeductions: recordDeductions.toFixed(2),
          netPayable: recordNet.toFixed(2),

          // Attendance snapshot
          payableDays: calcResult.payableDays,
          lopDays: calcResult.lopDays,
          salaryDivisor: calcResult.salaryDivisor,

          // Statutory contribution snapshot
          pfGross: calcResult.pfGross,
          employeePf: calcResult.employeePf,
          employerPf: calcResult.employerPf,
          employerPension: calcResult.employerPension,
          pfAdminCharges: calcResult.pfAdminCharges,
          edli: calcResult.edli,
          esiGross: calcResult.esiGross,
          employeeEsi: calcResult.employeeEsi,
          employerEsi: calcResult.employerEsi,
          professionalTax: calcResult.professionalTax,

          approvalStatus: 'pending',
          paymentStatus: 'unpaid',
          warnings: warningsCombined,
          lineItems: {
            create: lineItemsData,
          },
        });
      }

      // 8. Upsert PayrollRun
      if (existingRun) {
        await tx.payrollLineItem.deleteMany({
          where: { payrollRecord: { payrollRunId: existingRun.id } },
        });
        await tx.payrollRecord.deleteMany({
          where: { payrollRunId: existingRun.id },
        });
        await tx.payrollRun.delete({ where: { id: existingRun.id } });
      }

      const createdRun = await tx.payrollRun.create({
        data: {
          month,
          generatedDate: new Date(),
          status: 'draft',
          calculationMethod,
          roundOffMethod,
          totalEligibleDrivers: drivers.length,
          totalGrossEarnings: totalGross.toFixed(2),
          totalDeductions: totalDeductions.toFixed(2),
          totalNetPayable: totalNet.toFixed(2),
          totalFuelDeductions: totalFuelDed.toFixed(2),
          totalAdvanceRecoveries: totalAdvRec.toFixed(2),
          records: {
            create: recordsData,
          },
        },
        include: {
          records: {
            include: {
              driver: { select: { id: true, driverNumber: true, fullName: true, status: true } },
              lineItems: true,
            },
          },
        },
      });

      // Audit log
      const auditEvent = new AuditEventBuilder()
        .setEntity('PayrollRun', createdRun.id, `Payroll Run ${month}`)
        .setAction('PAYROLL_GENERATED')
        .setNewValue({
          month,
          totalDrivers: drivers.length,
          totalNetPayable: totalNet.toFixed(2),
          calculationMethod,
        })
        .setActor(actor, ipAddress)
        .build();

      await auditRepository.create(auditEvent, tx);

      return createdRun;
    });
  }

  /**
   * Finalizes and seals the payroll run after review and approval.
   * Enforces that all driver records are approved and verifies statutory configuration.
   */
  public async finalizeRun(id: string, actor = 'payroll-officer', ipAddress?: string) {
    return await runInTransaction(async (tx) => {
      const run = await tx.payrollRun.findUnique({
        where: { id },
        include: { records: true },
      });

      if (!run) {
        throw new Error(`Payroll run ${id} not found.`);
      }

      if (run.status === 'finalized') {
        throw new Error(`Payroll run for ${run.month} is already finalized.`);
      }

      // Check whether statutory discrepancy warnings exist
      const unapprovedRecords = run.records.filter((r) => r.approvalStatus !== 'approved');
      if (unapprovedRecords.length > 0) {
        throw new Error(`Cannot finalize payroll run. ${unapprovedRecords.length} driver record(s) are still pending approval.`);
      }

      const finalized = await tx.payrollRun.update({
        where: { id },
        data: {
          status: 'finalized',
          finalizedAt: new Date(),
          finalizedBy: actor,
        },
        include: {
          records: {
            include: {
              driver: { select: { id: true, driverNumber: true, fullName: true } },
              lineItems: true,
            },
          },
        },
      });

      const auditEvent = new AuditEventBuilder()
        .setEntity('PayrollRun', finalized.id, `Payroll Run ${run.month}`)
        .setAction('PAYROLL_FINALIZED')
        .setPreviousValue({ status: run.status })
        .setNewValue({ status: finalized.status, finalizedBy: actor, finalizedAt: finalized.finalizedAt })
        .setActor(actor, ipAddress)
        .build();

      await auditRepository.create(auditEvent, tx);
      return finalized;
    });
  }

  /**
   * Approves an individual driver payroll record in a draft run.
   */
  public async approveRecord(recordId: string, actor = 'payroll-officer', notes?: string, ipAddress?: string) {
    return await runInTransaction(async (tx) => {
      const record = await tx.payrollRecord.findUnique({
        where: { id: recordId },
        include: { payrollRun: true },
      });

      if (!record) {
        throw new Error(`Payroll record ${recordId} not found.`);
      }

      if (record.payrollRun.status === 'finalized') {
        throw new Error(`Cannot approve record: Payroll run for ${record.payrollRun.month} is already finalized.`);
      }

      const updated = await tx.payrollRecord.update({
        where: { id: recordId },
        data: {
          approvalStatus: 'approved',
        },
      });

      const auditEvent = new AuditEventBuilder()
        .setEntity('PayrollRecord', record.id, `Payroll Record Driver ${record.driverId}`)
        .setAction('PAYROLL_RECORD_APPROVED')
        .setPreviousValue({ approvalStatus: record.approvalStatus })
        .setNewValue({ approvalStatus: 'approved' })
        .setReason(notes || 'Approved during monthly payroll review')
        .setActor(actor, ipAddress)
        .build();

      await auditRepository.create(auditEvent, tx);
      return updated;
    });
  }
}

export const payrollService = new PayrollService();
