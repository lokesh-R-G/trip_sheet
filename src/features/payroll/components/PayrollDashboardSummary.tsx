import React from 'react';
import { formatCurrency } from '../../../utils/formatters';
import { Badge } from '../../../components/common/Badge';
import { PayrollRun, Driver } from '../../../types';
import {
  WalletCards,
  Users,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  TrendingDown,
  Building2,
  FileCheck2,
  CheckCircle2,
  Info
} from 'lucide-react';

interface PayrollDashboardSummaryProps {
  activeRun?: PayrollRun;
  drivers: Driver[];
  selectedMonth: string;
  onNavigateToSalaryStructures?: () => void;
  onFilterMissingStructures?: () => void;
  onFilterWarnings?: () => void;
  onFilterPendingApprovals?: () => void;
}

export const PayrollDashboardSummary: React.FC<PayrollDashboardSummaryProps> = ({
  activeRun,
  drivers,
  selectedMonth,
  onNavigateToSalaryStructures,
  onFilterMissingStructures,
  onFilterWarnings,
  onFilterPendingApprovals,
}) => {
  // Real drivers count and assignment status
  const activeDrivers = drivers.filter(d => d.status === 'active');
  const driversWithStructure = activeDrivers.filter(d => Boolean(d.salaryStructureId));
  const driversWithoutStructure = activeDrivers.filter(d => !d.salaryStructureId);

  // Active run stats
  const totalEnrolled = activeRun?.records.length || 0;
  const approvedCount = activeRun?.records.filter(r => r.approvalStatus === 'approved').length || 0;
  const pendingCount = totalEnrolled - approvedCount;
  const recordsWithWarnings = activeRun?.records.filter(r => r.warnings && r.warnings.length > 0) || [];
  const totalWarningsCount = recordsWithWarnings.reduce((acc, r) => acc + (r.warnings?.length || 0), 0);

  // Financial figures
  const totalGross = activeRun?.totalGrossEarnings || 0;
  const totalDeductions = activeRun?.totalDeductions || 0;
  const totalNet = activeRun?.totalNetPayable || 0;

  // Breakdown of statutory deductions across records
  const totalEmployeePf = activeRun?.records.reduce((acc, r) => acc + (r.employeePf || 0), 0) || 0;
  const totalEmployeeEsi = activeRun?.records.reduce((acc, r) => acc + (r.employeeEsi || 0), 0) || 0;
  const totalPt = activeRun?.records.reduce((acc, r) => acc + (r.professionalTax || 0), 0) || 0;
  const totalOtherDeductions = activeRun?.records.reduce((acc, r) => acc + (r.fuelDeductions || 0) + (r.advanceRecoveries || 0) + (r.otherDeductions || 0), 0) || 0;

  // Employer statutory liability
  const totalEmployerPf = activeRun?.records.reduce((acc, r) => acc + (r.employerPf || 0), 0) || 0;
  const totalEmployerPension = activeRun?.records.reduce((acc, r) => acc + (r.employerPension || 0), 0) || 0;
  const totalEmployerEsi = activeRun?.records.reduce((acc, r) => acc + (r.employerEsi || 0), 0) || 0;
  const totalEmployerStatutoryLiability = totalEmployerPf + totalEmployerPension + totalEmployerEsi;

  return (
    <div className="space-y-4">
      {/* Actionable Missing Structure Alert Banner if active drivers lack structures */}
      {driversWithoutStructure.length > 0 && (
        <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-xl text-amber-900 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-amber-100 rounded-lg text-amber-800">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold">
                {driversWithoutStructure.length} Active Driver{driversWithoutStructure.length > 1 ? 's' : ''} Lack Salary Structure Assignment
              </p>
              <p className="text-[11px] text-amber-700">
                Only drivers with active salary structure assignments are processed in payroll runs. {driversWithStructure.length} drivers currently assigned.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onFilterMissingStructures && (
              <button
                type="button"
                onClick={onFilterMissingStructures}
                className="px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-100/80 hover:bg-amber-200/80 rounded-md transition-colors"
              >
                View Unassigned Drivers ({driversWithoutStructure.length})
              </button>
            )}
            {onNavigateToSalaryStructures && (
              <button
                type="button"
                onClick={onNavigateToSalaryStructures}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-md transition-colors flex items-center gap-1"
              >
                Assign Structures <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {/* KPI 1: Gross Remuneration */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-gray-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider">Gross Remuneration</span>
              <WalletCards className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-2xl font-bold font-mono text-gray-900">
              {formatCurrency(totalGross)}
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-gray-100 text-[11px] text-gray-500 flex justify-between items-center">
            <span>Enrolled Pilots:</span>
            <span className="font-semibold text-gray-800">{totalEnrolled} active</span>
          </div>
        </div>

        {/* KPI 2: Total Statutory Deductions */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-gray-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider">Statutory & Other Deductions</span>
              <TrendingDown className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-bold font-mono text-rose-700">
              {formatCurrency(totalDeductions)}
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-gray-100 text-[11px] text-gray-500 flex justify-between items-center">
            <span>PF: {formatCurrency(totalEmployeePf)}</span>
            <span>ESI: {formatCurrency(totalEmployeeEsi)}</span>
            <span>PT: {formatCurrency(totalPt)}</span>
          </div>
        </div>

        {/* KPI 3: Approval Progress */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-gray-500 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider">Review & Approval</span>
              <FileCheck2 className="w-4 h-4 text-purple-600" />
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold font-mono text-purple-700">
                {approvedCount}
              </span>
              <span className="text-xs font-semibold text-gray-400">/ {totalEnrolled} approved</span>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
            {pendingCount > 0 ? (
              <button
                type="button"
                onClick={onFilterPendingApprovals}
                className="text-amber-700 hover:text-amber-800 font-semibold flex items-center gap-1 hover:underline"
              >
                <span>{pendingCount} pending review</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            ) : totalEnrolled > 0 ? (
              <span className="text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> 100% Approved
              </span>
            ) : (
              <span className="text-gray-400">No records</span>
            )}
            {recordsWithWarnings.length > 0 && (
              <button
                type="button"
                onClick={onFilterWarnings}
                className="text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1 hover:underline"
              >
                <AlertTriangle className="w-3 h-3" /> {recordsWithWarnings.length} alert{recordsWithWarnings.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        </div>

        {/* KPI 4: Total Net Payable */}
        <div className="bg-emerald-50/40 p-4 rounded-xl border border-emerald-300 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-emerald-800 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Net Payable</span>
              <Building2 className="w-4 h-4 text-emerald-800" />
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-900">
              {formatCurrency(totalNet)}
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-emerald-200 text-[11px] text-emerald-800 flex justify-between items-center">
            <span>Disbursement Liability</span>
            <Badge
              status={activeRun?.status || 'uninitiated'}
              size="sm"
            />
          </div>
        </div>
      </div>

      {/* Supplementary Operational Banner: Statutory Employer Matching Summary */}
      {activeRun && totalEnrolled > 0 && (
        <div className="p-3 bg-white rounded-xl border border-gray-200 shadow-xs flex flex-wrap items-center justify-between text-xs gap-3">
          <div className="flex items-center gap-2 text-gray-700">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold">Employer Statutory Contribution Liability:</span>
            <span className="font-mono font-bold text-gray-900">{formatCurrency(totalEmployerStatutoryLiability)}</span>
            <span className="text-gray-400 text-[11px]">(PF Employer: {formatCurrency(totalEmployerPf)} • EPS: {formatCurrency(totalEmployerPension)} • ESI: {formatCurrency(totalEmployerEsi)})</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-gray-500 font-sans">
            <span>Calculation Divisor: <strong className="text-gray-800">{activeRun.calculationMethod || 'Fixed 30 Days'}</strong></span>
            <span>Rounding: <strong className="text-gray-800">{activeRun.roundOffMethod || 'Standard Nearest'}</strong></span>
          </div>
        </div>
      )}
    </div>
  );
};
