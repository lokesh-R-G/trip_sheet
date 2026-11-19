import React, { useState, useMemo } from 'react';
import { useFleetStore } from '../../services/store';
import { PayrollRecord } from '../../types';
import { DataTable, Column } from '../../components/common/DataTable';
import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { formatCurrency } from '../../utils/formatters';
import { PageId } from '../../components/layout/Sidebar';
import { PayrollDashboardSummary } from './components/PayrollDashboardSummary';
import { DriverPayrollDetailModalContent } from './components/DriverPayrollDetailModalContent';
import { MissingStructureAlertModalContent } from './components/MissingStructureAlertModalContent';
import {
  Calendar,
  Lock,
  AlertTriangle,
  FileCheck2,
  Eye,
  RefreshCw,
  Check,
  CheckCircle2,
  ShieldCheck,
  Filter,
  Users,
  Search,
  ExternalLink,
  ChevronDown
} from 'lucide-react';

interface PayrollViewProps {
  onNavigate: (page: PageId) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({ onNavigate }) => {
  const {
    payrollRuns,
    drivers,
    salaryStructures,
    generatePayrollForMonth,
    approvePayrollRecord,
    finalizePayrollRun,
  } = useFleetStore();

  // Selection states
  const [selectedMonth, setSelectedMonth] = useState('2026-11');
  const [calculationMethod, setCalculationMethod] = useState<'Fixed 30 Days' | 'Calendar Days' | 'Working Days'>('Fixed 30 Days');
  
  // Filtering states
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [warningFilter, setWarningFilter] = useState<'all' | 'with_warnings' | 'valid_only'>('all');
  const [selectedSalaryStructure, setSelectedSalaryStructure] = useState<string>('all');

  // Modals & Dialogs
  const [selectedRecord, setSelectedRecord] = useState<PayrollRecord | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isFinalizeConfirmOpen, setIsFinalizeConfirmOpen] = useState(false);
  const [isUnassignedDriversModalOpen, setIsUnassignedDriversModalOpen] = useState(false);

  // Status feedback
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [isApprovingId, setIsApprovingId] = useState<string | null>(null);

  // Active payroll run for the selected month
  const activeRun = payrollRuns.find(r => r.month === selectedMonth);

  // Drivers without structure
  const activeDrivers = drivers.filter(d => d.status === 'active');
  const unassignedDrivers = activeDrivers.filter(d => !d.salaryStructureId);

  // Filtered records based on controls
  const filteredRecords = useMemo(() => {
    if (!activeRun?.records) return [];
    return activeRun.records.filter(r => {
      // Approval Filter
      if (approvalFilter === 'approved' && r.approvalStatus !== 'approved') return false;
      if (approvalFilter === 'pending' && r.approvalStatus === 'approved') return false;

      // Warning Filter
      const hasWarnings = r.warnings && r.warnings.length > 0;
      if (warningFilter === 'with_warnings' && !hasWarnings) return false;
      if (warningFilter === 'valid_only' && hasWarnings) return false;

      // Structure Filter
      if (selectedSalaryStructure !== 'all' && r.salaryStructureName !== selectedSalaryStructure) return false;

      return true;
    });
  }, [activeRun, approvalFilter, warningFilter, selectedSalaryStructure]);

  // Unique structure names in current run
  const structureOptions = useMemo(() => {
    if (!activeRun?.records) return [];
    const set = new Set<string>();
    activeRun.records.forEach(r => {
      if (r.salaryStructureName) set.add(r.salaryStructureName);
    });
    return Array.from(set);
  }, [activeRun]);

  // Handlers
  const handleGenerate = async () => {
    try {
      setIsGenerating(true);
      setErrorMsg(null);
      await generatePayrollForMonth(selectedMonth, { calculationMethod });
      setFeedback(`Payroll cycle for ${selectedMonth} generated successfully via ${calculationMethod}.`);
      setTimeout(() => setFeedback(null), 5000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate monthly payroll.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApproveRecord = async (recordId: string) => {
    try {
      setIsApprovingId(recordId);
      setErrorMsg(null);
      await approvePayrollRecord(recordId, 'Approved in driver payroll review console');
      setFeedback('Driver payroll record approved successfully.');
      if (selectedRecord && selectedRecord.id === recordId) {
        setSelectedRecord({ ...selectedRecord, approvalStatus: 'approved' });
      }
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to approve driver payroll record.');
    } finally {
      setIsApprovingId(null);
    }
  };

  const handleConfirmFinalize = async () => {
    try {
      if (!activeRun) return;
      setIsFinalizing(true);
      setIsFinalizeConfirmOpen(false);
      setErrorMsg(null);
      await finalizePayrollRun(activeRun.id);
      setFeedback(`Payroll cycle for ${selectedMonth} is now permanently finalized and sealed.`);
      setTimeout(() => setFeedback(null), 6000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to finalize payroll run.');
    } finally {
      setIsFinalizing(false);
    }
  };

  // Pre-check for Finalize Action
  const pendingApprovalsCount = activeRun?.records.filter(r => r.approvalStatus !== 'approved').length || 0;
  const canFinalize = activeRun && activeRun.status !== 'finalized' && pendingApprovalsCount === 0;

  // Table Columns Definition
  const columns: Column<PayrollRecord>[] = [
    {
      key: 'driverNumber',
      header: 'Pilot / ID',
      sortable: true,
      render: r => (
        <div>
          <span className="font-mono font-bold text-emerald-800 text-xs block">{r.driverNumber}</span>
          <span className="text-[10px] text-gray-500 font-sans">{r.driverName}</span>
        </div>
      )
    },
    {
      key: 'salaryStructureName',
      header: 'Salary Structure',
      sortable: true,
      render: r => (
        <div>
          <span className="font-medium text-gray-900 text-xs block">{r.salaryStructureName}</span>
          <span className="text-[10px] text-gray-400 font-sans">Divisor: {r.salaryDivisor ?? 30}</span>
        </div>
      )
    },
    {
      key: 'payableDays',
      header: 'Attendance / LOP',
      sortable: true,
      render: r => (
        <div className="text-xs">
          <span className="font-mono font-bold text-emerald-700">{r.payableDays ?? 30} days</span>
          {Number(r.lopDays || 0) > 0 ? (
            <span className="font-mono text-rose-600 block text-[10px] font-semibold">−{r.lopDays} LOP</span>
          ) : (
            <span className="text-[10px] text-gray-400 block">0 LOP</span>
          )}
        </div>
      )
    },
    {
      key: 'grossEarnings',
      header: 'Gross Earnings',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono font-bold text-emerald-800 text-xs">
          {formatCurrency(r.grossEarnings)}
        </span>
      )
    },
    {
      key: 'employeePf',
      header: 'PF (12%)',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono text-gray-700 text-xs">
          {formatCurrency(r.employeePf || 0)}
        </span>
      )
    },
    {
      key: 'employeeEsi',
      header: 'ESI (0.75%)',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono text-gray-700 text-xs">
          {formatCurrency(r.employeeEsi || 0)}
        </span>
      )
    },
    {
      key: 'professionalTax',
      header: 'PT',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono text-gray-700 text-xs">
          {formatCurrency(r.professionalTax || 0)}
        </span>
      )
    },
    {
      key: 'totalDeductions',
      header: 'Total Deductions',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono font-bold text-rose-700 text-xs">
          {formatCurrency(r.totalDeductions)}
        </span>
      )
    },
    {
      key: 'netPayable',
      header: 'Net Payable',
      sortable: true,
      align: 'right',
      render: r => (
        <span className="font-mono font-bold text-gray-900 text-sm">
          {formatCurrency(r.netPayable)}
        </span>
      )
    },
    {
      key: 'approvalStatus',
      header: 'Status',
      render: r => (
        <Badge
          status={r.approvalStatus === 'approved' ? 'approved' : 'pending'}
          size="sm"
        />
      )
    },
    {
      key: 'warnings',
      header: 'Audit Review',
      render: r => (
        <div>
          {r.warnings && r.warnings.length > 0 ? (
            <span
              className="text-[11px] text-amber-700 font-semibold flex items-center gap-1 cursor-pointer"
              title={r.warnings.join(' ')}
              onClick={() => {
                setSelectedRecord(r);
                setIsDetailModalOpen(true);
              }}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{r.warnings.length} warning{r.warnings.length > 1 ? 's' : ''}</span>
            </span>
          ) : (
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Valid
            </span>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: r => (
        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          {r.approvalStatus !== 'approved' && activeRun?.status !== 'finalized' && (
            <button
              type="button"
              onClick={() => handleApproveRecord(r.id)}
              disabled={isApprovingId === r.id}
              title="Approve driver payroll record"
              className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded text-xs font-semibold flex items-center gap-1 border border-emerald-200 transition-colors disabled:opacity-50"
            >
              <Check className={`w-3.5 h-3.5 ${isApprovingId === r.id ? 'animate-spin' : ''}`} />
              <span>Approve</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectedRecord(r);
              setIsDetailModalOpen(true);
            }}
            title="Inspect full earnings and statutory breakdown"
            className="p-1.5 text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-4">
      {/* 1. TOP WORKSPACE & CONTROL BAR */}
      <div className="p-4 rounded-xl bg-white border border-gray-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              Driver Attendance & Payroll Workspace: {selectedMonth}
              {activeRun && (
                <Badge
                  status={activeRun.status}
                  size="sm"
                />
              )}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Authoritative Calculation Parity with ESS/HRMS • Divisor:{' '}
              <strong className="text-gray-700">{activeRun?.calculationMethod || calculationMethod}</strong>
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center flex-wrap gap-2.5">
          {/* Month Selector */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-semibold text-gray-600">Month:</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 font-semibold bg-gray-50 text-gray-800 focus:outline-emerald-600"
            />
          </div>

          {/* Salary Divisor Selector */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-semibold text-gray-600">Divisor:</label>
            <select
              value={calculationMethod}
              onChange={e => setCalculationMethod(e.target.value as any)}
              disabled={activeRun?.status === 'finalized'}
              className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 font-semibold bg-gray-50 text-gray-800 disabled:opacity-60"
            >
              <option value="Fixed 30 Days">Fixed 30 Days (Active ESS)</option>
              <option value="Calendar Days">Calendar Days</option>
              <option value="Working Days">Working Days</option>
            </select>
          </div>

          {/* Generate / Recalculate Button */}
          {activeRun?.status !== 'finalized' && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating}
              className="px-3.5 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 ${isGenerating ? 'animate-spin' : ''}`} />
              <span>{activeRun ? 'Recalculate Run' : 'Generate Run'}</span>
            </button>
          )}

          {/* Finalize Action */}
          {activeRun && activeRun.status !== 'finalized' && (
            <button
              type="button"
              onClick={() => setIsFinalizeConfirmOpen(true)}
              disabled={!canFinalize || isFinalizing}
              title={
                pendingApprovalsCount > 0
                  ? `Cannot finalize: ${pendingApprovalsCount} pilot record(s) pending approval`
                  : 'Permanently seal this payroll run'
              }
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Finalize & Seal Payroll</span>
            </button>
          )}

          {/* Finalized Payslips Button */}
          {activeRun?.status === 'finalized' && (
            <button
              type="button"
              onClick={() => onNavigate('payslips')}
              className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Generate / Print Payslips</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. ALERTS & FEEDBACK NOTICES */}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 3. PAYROLL DASHBOARD SUMMARY METRICS */}
      <PayrollDashboardSummary
        activeRun={activeRun}
        drivers={drivers}
        selectedMonth={selectedMonth}
        onNavigateToSalaryStructures={() => onNavigate('salary-structures')}
        onFilterMissingStructures={() => setIsUnassignedDriversModalOpen(true)}
        onFilterWarnings={() => setWarningFilter('with_warnings')}
        onFilterPendingApprovals={() => setApprovalFilter('pending')}
      />

      {/* 4. DRIVER PAYROLL RECORDS WORKSPACE TABLE */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        {/* Table Toolbar & Multi-Filter Controls */}
        <div className="p-3.5 border-b border-gray-200 bg-gray-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center flex-wrap gap-2">
            <span className="font-bold text-gray-700 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-gray-500" /> Filters:
            </span>

            {/* Approval Filter Pill */}
            <select
              value={approvalFilter}
              onChange={e => setApprovalFilter(e.target.value as any)}
              className="px-2.5 py-1 bg-white border border-gray-300 rounded-md font-medium text-gray-700 focus:outline-emerald-600"
            >
              <option value="all">All Approvals ({activeRun?.records.length || 0})</option>
              <option value="approved">Approved Only</option>
              <option value="pending">Pending Approval</option>
            </select>

            {/* Warning Filter Pill */}
            <select
              value={warningFilter}
              onChange={e => setWarningFilter(e.target.value as any)}
              className="px-2.5 py-1 bg-white border border-gray-300 rounded-md font-medium text-gray-700 focus:outline-emerald-600"
            >
              <option value="all">All Audit Statuses</option>
              <option value="with_warnings">Has Audit Warnings</option>
              <option value="valid_only">Valid Only</option>
            </select>

            {/* Structure Filter Pill */}
            {structureOptions.length > 0 && (
              <select
                value={selectedSalaryStructure}
                onChange={e => setSelectedSalaryStructure(e.target.value)}
                className="px-2.5 py-1 bg-white border border-gray-300 rounded-md font-medium text-gray-700 focus:outline-emerald-600"
              >
                <option value="all">All Salary Structures ({structureOptions.length})</option>
                {structureOptions.map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            )}

            {(approvalFilter !== 'all' || warningFilter !== 'all' || selectedSalaryStructure !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setApprovalFilter('all');
                  setWarningFilter('all');
                  setSelectedSalaryStructure('all');
                }}
                className="text-xs text-emerald-700 hover:text-emerald-800 font-semibold underline px-1"
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="text-gray-500 text-[11px] font-sans">
            Showing <strong className="text-gray-800">{filteredRecords.length}</strong> of {activeRun?.records.length || 0} driver records
          </div>
        </div>

        {/* Data Table */}
        <DataTable
          data={filteredRecords}
          columns={columns}
          searchPlaceholder="Search enrolled pilots by name, pilot #, or structure..."
          searchFilter={(r, q) =>
            r.driverName.toLowerCase().includes(q) ||
            r.driverNumber.toLowerCase().includes(q) ||
            r.salaryStructureName.toLowerCase().includes(q)
          }
          emptyMessage={
            !activeRun
              ? `No payroll generated for ${selectedMonth}. Click 'Generate Run' above to calculate attendance-based salary.`
              : 'No driver records match the selected filter criteria.'
          }
          onRowClick={r => {
            setSelectedRecord(r);
            setIsDetailModalOpen(true);
          }}
        />
      </div>

      {/* 5. DRIVER PAYROLL DETAILS MODAL */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        title={`Driver Payroll Breakdown: ${selectedRecord?.driverName} (${selectedRecord?.driverNumber})`}
        subtitle={`Salary Structure: ${selectedRecord?.salaryStructureName} • Month: ${selectedMonth}`}
        maxWidth="4xl"
      >
        {selectedRecord && (
          <DriverPayrollDetailModalContent
            record={selectedRecord}
            month={selectedMonth}
            isRunFinalized={activeRun?.status === 'finalized'}
            onApprove={handleApproveRecord}
          />
        )}
      </Modal>

      {/* 6. UNASSIGNED DRIVERS MODAL */}
      <Modal
        isOpen={isUnassignedDriversModalOpen}
        onClose={() => setIsUnassignedDriversModalOpen(false)}
        title="Unassigned Commercial Drivers Audit"
        subtitle={`${unassignedDrivers.length} active drivers lack salary structure templates`}
        maxWidth="lg"
      >
        <MissingStructureAlertModalContent
          unassignedDrivers={unassignedDrivers}
          salaryStructures={salaryStructures}
          onNavigateToSalaryStructures={() => {
            setIsUnassignedDriversModalOpen(false);
            onNavigate('salary-structures');
          }}
        />
      </Modal>

      {/* 7. CONFIRM FINALIZE DIALOG */}
      <ConfirmDialog
        isOpen={isFinalizeConfirmOpen}
        onClose={() => setIsFinalizeConfirmOpen(false)}
        onConfirm={handleConfirmFinalize}
        title="Finalize & Seal Monthly Payroll?"
        message={`You are about to permanently finalize and seal driver payroll for ${selectedMonth} (${activeRun?.records.length || 0} drivers). Once finalized, attendance interpretations, salary proration, and statutory deduction figures will be permanently locked. No further recalculations or edits can be performed.`}
        confirmLabel="Finalize & Seal Payroll"
        type="primary"
        isLoading={isFinalizing}
      />
    </div>
  );
};
