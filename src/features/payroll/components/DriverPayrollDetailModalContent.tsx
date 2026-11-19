import React from 'react';
import { formatCurrency } from '../../../utils/formatters';
import { Badge } from '../../../components/common/Badge';
import { PayrollRecord } from '../../../types';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Building2,
  Clock,
  User,
  CreditCard,
  Briefcase,
  FileCheck
} from 'lucide-react';

interface DriverPayrollDetailModalContentProps {
  record: PayrollRecord;
  month: string;
  isRunFinalized?: boolean;
  onApprove?: (recordId: string) => void;
}

export const DriverPayrollDetailModalContent: React.FC<DriverPayrollDetailModalContentProps> = ({
  record,
  month,
  isRunFinalized = false,
  onApprove,
}) => {
  // Calculations & groupings from lineItems
  const earnings = record.lineItems.filter(item => item.type === 'earning');
  const deductions = record.lineItems.filter(item => item.type === 'deduction');

  return (
    <div className="space-y-4 text-xs">
      {/* SECTION A: Driver Header & Structure Identification */}
      <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-100 text-emerald-800 rounded-lg">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900 text-sm">{record.driverName}</span>
              <span className="font-mono text-xs px-1.5 py-0.5 bg-white border border-gray-300 rounded text-emerald-800 font-bold">
                {record.driverNumber}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 flex items-center gap-2 mt-0.5">
              <span>Salary Structure: <strong className="text-gray-800">{record.salaryStructureName}</strong></span>
              <span>•</span>
              <span>Cycle: <strong className="text-gray-800">{month}</strong></span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            status={record.approvalStatus === 'approved' ? 'approved' : 'pending'}
            size="sm"
          />
          <Badge
            status={record.paymentStatus}
            size="sm"
          />
        </div>
      </div>

      {/* SECTION B: Attendance & Proration Snapshot */}
      <div className="p-3.5 bg-white border border-gray-200 rounded-xl space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-gray-800 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-700" /> Attendance Interpretation & Salary Proration
          </span>
          <span className="text-[10px] text-gray-400 font-mono">
            Daily Rate = Monthly Gross ÷ Divisor ({record.salaryDivisor ?? 30})
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center pt-1">
          <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg">
            <span className="text-[10px] text-emerald-800 block uppercase font-bold tracking-wider">Payable Days</span>
            <span className="font-mono font-bold text-emerald-900 text-base">{record.payableDays ?? 30}</span>
            <span className="text-[9px] text-emerald-700 block mt-0.5">Present / Paid Leaves / Rest</span>
          </div>

          <div className="p-2.5 bg-rose-50/60 border border-rose-200 rounded-lg">
            <span className="text-[10px] text-rose-800 block uppercase font-bold tracking-wider">Loss of Pay (LOP)</span>
            <span className="font-mono font-bold text-rose-700 text-base">{record.lopDays ?? 0}</span>
            <span className="text-[9px] text-rose-600 block mt-0.5">Absent / Unpaid Leaves</span>
          </div>

          <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-lg">
            <span className="text-[10px] text-gray-600 block uppercase font-bold tracking-wider">Salary Divisor</span>
            <span className="font-mono font-bold text-gray-800 text-base">{record.salaryDivisor ?? 30}</span>
            <span className="text-[9px] text-gray-500 block mt-0.5">Payroll Settings Method</span>
          </div>
        </div>
      </div>

      {/* SECTION C: Warnings / Audit Exceptions */}
      {record.warnings && record.warnings.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            Audit Review & Validation Exceptions ({record.warnings.length}):
          </div>
          <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-800 pl-1">
            {record.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* SECTION D: Statutory Contributions Snapshot */}
      <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-xl space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-blue-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-blue-700" /> Statutory Contributions & Compliance Breakdown
          </span>
          <span className="text-[10px] text-blue-700 font-sans">
            PF Wage Base: <strong className="font-mono">{formatCurrency(record.pfGross || record.basicSalary || 0)}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          {/* Employee Deductions */}
          <div className="p-2.5 bg-white/80 rounded-lg border border-blue-100 space-y-1.5">
            <span className="font-bold text-gray-700 block uppercase text-[10px]">Employee Deductions (Gross Salary)</span>
            <div className="flex justify-between">
              <span className="text-gray-600">Employee PF (12%):</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.employeePf || 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Employee ESI (0.75%):</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.employeeEsi || 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Professional Tax (PT):</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.professionalTax || 0)}</span>
            </div>
          </div>

          {/* Employer Contributions */}
          <div className="p-2.5 bg-white/80 rounded-lg border border-blue-100 space-y-1.5">
            <span className="font-bold text-gray-700 block uppercase text-[10px]">Employer Contributions (Company)</span>
            <div className="flex justify-between">
              <span className="text-gray-600">Employer PF:</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.employerPf || 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Employer Pension (EPS 8.33%):</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.employerPension || 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Employer ESI (3.25%):</span>
              <span className="font-mono font-bold text-gray-900">{formatCurrency(record.employerEsi || 0)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION E: Line Items Breakdown (Earnings vs Deductions) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Earnings */}
        <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
          <div className="p-2.5 bg-emerald-50/70 border-b border-gray-200 text-[11px] font-bold text-emerald-900 flex justify-between">
            <span>Earnings Component</span>
            <span>Amount</span>
          </div>
          <div className="divide-y divide-gray-100 p-1">
            {earnings.length > 0 ? (
              earnings.map((item, idx) => (
                <div key={idx} className="p-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-gray-800">{item.name}</span>
                    <span className="text-[10px] text-gray-400 block capitalize">{item.category.replace(/_/g, ' ')}</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-800">
                    + {formatCurrency(item.amount)}
                  </span>
                </div>
              ))
            ) : (
              <div className="p-3 text-center text-gray-400 text-xs">No individual earnings listed</div>
            )}
          </div>
        </div>

        {/* Deductions */}
        <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
          <div className="p-2.5 bg-rose-50/70 border-b border-gray-200 text-[11px] font-bold text-rose-900 flex justify-between">
            <span>Deductions & Recoveries</span>
            <span>Amount</span>
          </div>
          <div className="divide-y divide-gray-100 p-1">
            {deductions.length > 0 ? (
              deductions.map((item, idx) => (
                <div key={idx} className="p-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-gray-800">{item.name}</span>
                    <span className="text-[10px] text-gray-400 block capitalize">{item.category.replace(/_/g, ' ')}</span>
                  </div>
                  <span className="font-mono font-bold text-rose-700">
                    − {formatCurrency(item.amount)}
                  </span>
                </div>
              ))
            ) : (
              <div className="p-3 text-center text-gray-400 text-xs">No individual deductions listed</div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION F: Financial Totals Summary Banner */}
      <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200 space-y-2">
        <div className="flex justify-between text-xs font-semibold text-gray-700">
          <span>Gross Remuneration (Attendance-Adjusted):</span>
          <span className="font-mono text-emerald-800">{formatCurrency(record.grossEarnings)}</span>
        </div>
        <div className="flex justify-between text-xs font-semibold text-gray-700">
          <span>Total Deductions & Recoveries:</span>
          <span className="font-mono text-rose-700">− {formatCurrency(record.totalDeductions)}</span>
        </div>
        <div className="pt-2 border-t border-gray-200 flex justify-between font-bold text-sm text-gray-900">
          <span>Net Salary Payable:</span>
          <span className="font-mono text-emerald-800 text-base">{formatCurrency(record.netPayable)}</span>
        </div>
      </div>

      {/* SECTION G: Approve Action in modal */}
      {record.approvalStatus !== 'approved' && !isRunFinalized && onApprove && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => onApprove(record.id)}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" /> Approve Driver Payroll Record
          </button>
        </div>
      )}
    </div>
  );
};
