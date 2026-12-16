import React, { useState, useEffect, useCallback } from 'react';
import { useFleetStore } from '../../services/store';
import { advanceApi, settlementApi } from '../../services/api';
import { DriverAdvance, AdvanceType, DriverLedgerSummary } from '../../types';
import { DriverLedgerView } from './DriverLedgerView';
import { DataTable, Column } from '../../components/common/DataTable';
import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { HandCoins, Plus, ArrowUpRight, CheckCircle2, ShieldCheck, DollarSign, RotateCcw, AlertCircle } from 'lucide-react';

export const AdvanceListView: React.FC = () => {
  const { advances, drivers, vehicles, trips, refreshAdvances, refreshTrips, refreshDrivers } = useFleetStore();

  const [viewMode, setViewMode] = useState<'ledger' | 'transactions'>('ledger');
  const [ledgerDriverId, setLedgerDriverId] = useState<string>(drivers[0]?.id || '');
  const [ledgerRefreshToken, setLedgerRefreshToken] = useState<number>(0);

  const [driverSummaries, setDriverSummaries] = useState<Record<string, DriverLedgerSummary>>({});
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [selectedAdvance, setSelectedAdvance] = useState<DriverAdvance | null>(null);
  const [returnDriverId, setReturnDriverId] = useState<string>('');
  const [returnDriverName, setReturnDriverName] = useState<string>('');
  const [returnMaxBalance, setReturnMaxBalance] = useState<number>(0);
  const [returnAmount, setReturnAmount] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form states for issuing advance
  const [driverId, setDriverId] = useState(drivers[0]?.id || '');

  useEffect(() => {
    if (!driverId && drivers.length > 0) {
      setDriverId(drivers[0].id);
    }
    if (!ledgerDriverId && drivers.length > 0) {
      setLedgerDriverId(drivers[0].id);
    }
  }, [drivers, driverId, ledgerDriverId]);

  const fetchAllSummaries = useCallback(async () => {
    if (drivers.length === 0) return;
    try {
      setSummaryError(null);
      const entries = await Promise.all(
        drivers.map(async (d) => {
          const summary = await advanceApi.getDriverSummary(d.id);
          return [d.id, summary] as const;
        })
      );
      const map: Record<string, DriverLedgerSummary> = {};
      for (const [id, sum] of entries) {
        map[id] = sum;
      }
      setDriverSummaries(map);
    } catch (err: any) {
      setSummaryError(err?.message || 'Unable to fetch authoritative driver ledger summaries.');
    }
  }, [drivers]);

  useEffect(() => {
    fetchAllSummaries();
  }, [fetchAllSummaries, advances.length]);

  const [vehicleId, setVehicleId] = useState('');
  const [tripId, setTripId] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState<number>(5000);
  const [advanceType, setAdvanceType] = useState<AdvanceType>('trip_advance');
  const [paymentMethod, setPaymentMethod] = useState<'Bank Transfer' | 'Cash' | 'Fuel Card' | 'Cheque'>('Bank Transfer');
  const [referenceNumber, setReferenceNumber] = useState(`ADV-VCH-${Math.floor(1000 + Math.random() * 9000)}`);
  const [advanceDate, setAdvanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');

  const summaryValues = Object.values(driverSummaries);
  const totalIssued = summaryValues.reduce((s, v) => s + Number(v.totalAdvancesIssued || 0), 0);
  const totalApprovedExpenses = summaryValues.reduce((s, v) => s + Number(v.totalApprovedExpenses || 0), 0);
  const totalPendingExpenses = summaryValues.reduce((s, v) => s + Number(v.pendingExpensesTotal || 0), 0);
  const totalReturned = summaryValues.reduce((s, v) => s + Number(v.totalCashReturns || 0), 0);
  const totalPayrollRecoveries = summaryValues.reduce((s, v) => s + Number(v.totalPayrollRecoveries || 0), 0);
  // Do not net negative balances against positive outstanding balances
  const totalOutstanding = summaryValues.reduce((s, v) => {
    const bal = Number(v.netOutstandingBalance || 0);
    return bal > 0 ? s + bal : s;
  }, 0);
  const totalOwedToDrivers = summaryValues.reduce((s, v) => {
    const bal = Number(v.netOutstandingBalance || 0);
    return bal < 0 ? s + Math.abs(bal) : s;
  }, 0);

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverId || advanceAmount <= 0 || isSubmitting) return;

    try {
      setIsSubmitting(true);
      await advanceApi.create({
        driverId,
        tripId: tripId || null,
        referenceNumber,
        transactionDate: advanceDate,
        transactionType: 'advance_issued',
        advanceType: advanceType === 'trip_advance' ? 'trip_advance' : 'operational_advance',
        amount: Number(advanceAmount),
        currency: 'INR',
        paymentMethod: paymentMethod.toLowerCase(),
        notes: notes.trim() || null,
      });

      await Promise.all([refreshAdvances(), refreshTrips(), refreshDrivers(), fetchAllSummaries()]);
      setLedgerRefreshToken((t) => t + 1);
      setFeedback({ message: `Successfully issued advance of ₹${advanceAmount} to driver.`, type: 'success' });
      setIsIssueModalOpen(false);
      setNotes('');
      setReferenceNumber(`ADV-VCH-${Math.floor(1000 + Math.random() * 9000)}`);
    } catch (err: any) {
      setFeedback({ message: err?.message || 'Failed to issue advance.', type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenReturnModal = async (adv: DriverAdvance | null, targetDriverId?: string) => {
    const dId = adv?.driverId || targetDriverId || ledgerDriverId;
    if (!dId) return;
    const drv = drivers.find((d) => d.id === dId);
    try {
      const sum = await advanceApi.getDriverSummary(dId);
      const maxBal = Math.max(0, Number(sum.netOutstandingBalance || 0));
      setSelectedAdvance(adv);
      setReturnDriverId(dId);
      setReturnDriverName(adv?.driverName || drv?.fullName || 'Driver');
      setReturnMaxBalance(maxBal);
      setReturnAmount(maxBal);
      setIsReturnModalOpen(true);
    } catch (err: any) {
      setFeedback({ message: err?.message || 'Failed to verify driver outstanding balance.', type: 'error' });
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnDriverId || returnAmount <= 0 || isSubmitting) return;

    try {
      setIsSubmitting(true);
      if (selectedAdvance?.tripId) {
        await settlementApi.recordCashReturn(selectedAdvance.tripId, {
          amount: Number(returnAmount),
          referenceNumber: `RET-${Date.now().toString().slice(-6)}`,
          transactionDate: new Date().toISOString().split('T')[0],
          paymentMethod: 'cash',
          notes: 'Driver cash return against outstanding advance',
        });
      } else {
        await advanceApi.create({
          driverId: returnDriverId,
          referenceNumber: `RET-${Date.now().toString().slice(-6)}`,
          transactionDate: new Date().toISOString().split('T')[0],
          transactionType: 'cash_return',
          amount: Number(returnAmount),
          currency: 'INR',
          paymentMethod: 'cash',
          notes: 'Driver-level cash return against continuous advance ledger',
        });
      }

      await Promise.all([refreshAdvances(), refreshTrips(), refreshDrivers(), fetchAllSummaries()]);
      setLedgerRefreshToken((t) => t + 1);
      setFeedback({ message: `Recorded cash return of ₹${returnAmount}.`, type: 'success' });
      setIsReturnModalOpen(false);
    } catch (err: any) {
      setFeedback({ message: err?.message || 'Failed to record cash return.', type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: Column<DriverAdvance>[] = [
    {
      key: 'advanceDate',
      header: 'Date',
      sortable: true,
      render: a => <span className="font-medium text-gray-700">{formatDate(a.advanceDate)}</span>
    },
    {
      key: 'referenceNumber',
      header: 'Reference #',
      sortable: true,
      render: a => <span className="font-mono font-bold text-gray-900">{a.referenceNumber}</span>
    },
    {
      key: 'driverName',
      header: 'Driver',
      sortable: true,
      render: a => (
        <div>
          <span className="font-semibold text-gray-900">{a.driverName}</span>
          <span className="text-[11px] text-gray-400 block font-mono">{a.driverNumber}</span>
        </div>
      )
    },
    {
      key: 'advanceType',
      header: 'Advance Type',
      sortable: true,
      render: a => (
        <span className="capitalize px-2 py-0.5 rounded text-xs bg-gray-100 text-gray-700 font-medium">
          {a.advanceType.replace(/_/g, ' ')}
        </span>
      )
    },
    {
      key: 'tripNumber',
      header: 'Linked Trip #',
      render: a => (
        <span className="font-mono text-emerald-800 font-semibold">
          {a.tripNumber || <span className="text-gray-400 italic font-sans">Pre-trip advance</span>}
        </span>
      )
    },
    {
      key: 'advanceAmount',
      header: 'Issued Amount',
      sortable: true,
      align: 'right',
      render: a => <span className="font-bold text-gray-900">{formatCurrency(a.advanceAmount)}</span>
    },
    {
      key: 'approvedExpensesAllocated',
      header: 'Approved Expenses',
      align: 'right',
      render: a => (
        <span className="font-medium text-gray-600">
          {formatCurrency(a.approvedExpensesAllocated)}
        </span>
      )
    },
    {
      key: 'amountReturned',
      header: 'Returned',
      align: 'right',
      render: a => (
        <span className="font-medium text-emerald-700">
          {formatCurrency(a.amountReturned)}
        </span>
      )
    },
    {
      key: 'outstandingBalance',
      header: 'Outstanding Balance',
      sortable: true,
      align: 'right',
      render: a => (
        <span className={`font-bold ${a.outstandingBalance > 0 ? 'text-rose-700' : 'text-gray-400'}`}>
          {formatCurrency(a.outstandingBalance)}
        </span>
      )
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: a => <Badge status={a.status} />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: a => {
        const drvBal = Number(driverSummaries[a.driverId]?.netOutstandingBalance ?? 0);
        return (
          <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
            {drvBal > 0 && a.status === 'active' && a.advanceAmount > 0 && (
              <button
                onClick={() => handleOpenReturnModal(a)}
                className="px-2.5 py-1 bg-white border border-gray-300 hover:bg-emerald-50 hover:text-emerald-800 text-gray-700 rounded text-[11px] font-semibold transition-colors"
              >
                Record Return
              </button>
            )}
          </div>
        );
      }
    }
  ];

  return (
    <div className="space-y-5">
      {/* Summary Cards (Backend-Derived) */}
      {summaryError ? (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{summaryError}</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Advances Issued</span>
            <div className="text-lg font-bold text-gray-900 mt-1">{formatCurrency(totalIssued)}</div>
            <span className="text-[11px] text-gray-400">Authoritative debits</span>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Approved Expenses</span>
            <div className="text-lg font-bold text-emerald-700 mt-1">{formatCurrency(totalApprovedExpenses)}</div>
            <span className="text-[11px] text-amber-700">Pending: {formatCurrency(totalPendingExpenses)}</span>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Cash Returned</span>
            <div className="text-lg font-bold text-blue-700 mt-1">{formatCurrency(totalReturned)}</div>
            <span className="text-[11px] text-gray-400">Credited to treasury</span>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs">
            <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">Salary Recoveries</span>
            <div className="text-lg font-bold text-purple-700 mt-1">{formatCurrency(totalPayrollRecoveries)}</div>
            <span className="text-[11px] text-gray-400">Posted payroll credits</span>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-rose-200 bg-rose-50/20 shadow-xs">
            <span className="text-[10px] font-semibold text-rose-700 uppercase tracking-wider">Outstanding Advances</span>
            <div className="text-lg font-bold text-rose-700 mt-1">{formatCurrency(totalOutstanding)}</div>
            <span className="text-[11px] text-rose-600">Recoverable from drivers</span>
          </div>
          <div className="bg-white p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
            <span className="text-[10px] font-semibold text-emerald-800 uppercase tracking-wider">Owed to Drivers</span>
            <div className="text-lg font-bold text-emerald-800 mt-1">{formatCurrency(totalOwedToDrivers)}</div>
            <span className="text-[11px] text-emerald-700">Company liability</span>
          </div>
        </div>
      )}

      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback(null)} className="font-bold ml-2">×</button>
        </div>
      )}

      {/* Table & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900 tracking-tight">Continuous Driver Advance Ledger</h2>
          <p className="text-xs text-gray-500">
            Driver-owned continuous advance & expense ledger across trips. Trip completion does not close driver balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5 text-xs">
            <button
              onClick={() => setViewMode('ledger')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                viewMode === 'ledger' ? 'bg-emerald-700 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              Driver Ledger
            </button>
            <button
              onClick={() => setViewMode('transactions')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                viewMode === 'transactions' ? 'bg-emerald-700 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              All Transactions ({advances.length})
            </button>
          </div>

          {viewMode === 'ledger' && ledgerDriverId && (
            <button
              onClick={() => handleOpenReturnModal(null, ledgerDriverId)}
              className="px-3 py-2 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Record Cash Return</span>
            </button>
          )}

          <button
            onClick={() => setIsIssueModalOpen(true)}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Disburse Driver Advance</span>
          </button>
        </div>
      </div>

      {viewMode === 'ledger' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <label className="font-semibold text-gray-700">Select Driver:</label>
            <select
              value={ledgerDriverId}
              onChange={(e) => setLedgerDriverId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-medium min-w-[240px]"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.driverNumber})
                </option>
              ))}
            </select>
          </div>
          {ledgerDriverId ? (
            <DriverLedgerView
              driverId={ledgerDriverId}
              driverName={drivers.find((d) => d.id === ledgerDriverId)?.fullName}
              refreshToken={ledgerRefreshToken}
            />
          ) : (
            <div className="p-6 text-center text-xs text-gray-500 bg-white rounded-xl border border-gray-200">
              No drivers available.
            </div>
          )}
        </div>
      ) : (
        <DataTable
          data={advances}
          columns={columns}
          searchPlaceholder="Search by reference #, driver name, or trip #..."
          searchFilter={(a, q) =>
            a.referenceNumber.toLowerCase().includes(q) ||
            a.driverName.toLowerCase().includes(q) ||
            a.driverNumber.toLowerCase().includes(q) ||
            (a.tripNumber?.toLowerCase().includes(q) ?? false)
          }
        />
      )}

      {/* Modal: Issue Advance */}
      <Modal
        isOpen={isIssueModalOpen}
        onClose={() => setIsIssueModalOpen(false)}
        title="Disburse Driver Advance"
        subtitle="Issue operational or trip advance funds with independent transaction tracking."
        maxWidth="xl"
      >
        <form onSubmit={handleIssueSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Driver *</label>
              <select
                value={driverId}
                onChange={e => {
                  setDriverId(e.target.value);
                  const d = drivers.find(drv => drv.id === e.target.value);
                  if (d?.currentVehicleId) setVehicleId(d.currentVehicleId);
                }}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 bg-white"
              >
                {drivers.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} ({d.driverNumber})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Advance Amount (₹) *</label>
              <input
                type="number"
                required
                min={100}
                value={advanceAmount}
                onChange={e => setAdvanceAmount(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Advance Type *</label>
              <select
                value={advanceType}
                onChange={e => setAdvanceType(e.target.value as any)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 bg-white"
              >
                <option value="trip_advance">Trip Advance (For tolls/loading)</option>
                <option value="operational_advance">Operational Advance</option>
                <option value="other_approved">Other Approved Advance</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Payment Method *</label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 bg-white"
              >
                <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
                <option value="Cash">Cash Voucher</option>
                <option value="Fuel Card">Fleet Fuel Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Disbursement Date</label>
              <input
                type="date"
                value={advanceDate}
                onChange={e => setAdvanceDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Reference / Voucher #</label>
              <input
                type="text"
                value={referenceNumber}
                onChange={e => setReferenceNumber(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Link to Active Trip (Optional)</label>
              <select
                value={tripId}
                onChange={e => setTripId(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 bg-white"
              >
                <option value="">None (Stand-alone advance)</option>
                {trips.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.tripNumber} ({t.vehicleReg} - {t.driverName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Assigned Vehicle</label>
              <select
                value={vehicleId}
                onChange={e => setVehicleId(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 bg-white"
              >
                <option value="">Select vehicle...</option>
                {vehicles.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNumber} ({v.vehicleType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Notes & Purpose</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="e.g. En route toll FASTag recharge, interstate permit fees..."
              className="w-full px-3 py-1.5 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="pt-3 border-t border-gray-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsIssueModalOpen(false)}
              className="px-4 py-2 font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs"
            >
              Confirm Disbursement
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Record Cash Return */}
      <Modal
        isOpen={isReturnModalOpen}
        onClose={() => setIsReturnModalOpen(false)}
        title="Record Cash Return"
        subtitle={`${returnDriverName} returning unspent advance balance to company treasury.`}
        maxWidth="sm"
      >
        <form onSubmit={handleConfirmReturn} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              Available Returnable Driver Balance: {formatCurrency(returnMaxBalance)}
            </label>
            <input
              type="number"
              required
              min={0.01}
              step="0.01"
              max={returnMaxBalance}
              value={returnAmount}
              onChange={e => setReturnAmount(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:outline-none focus:border-emerald-600 font-mono font-bold text-sm"
            />
          </div>

          <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 text-gray-600 text-[11px]">
            This reduces the driver's continuous advance ledger balance{selectedAdvance?.tripId ? ' and updates the linked trip reconciliation' : ''}.
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsReturnModalOpen(false)}
              className="px-3 py-1.5 font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={returnMaxBalance <= 0 || isSubmitting}
              className="px-3 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg shadow-xs"
            >
              Record Return
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
