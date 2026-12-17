import React, { useEffect, useState, useCallback } from 'react';
import { advanceApi } from '../../services/api';
import { DriverLedgerResponse, DriverLedgerEntry } from '../../types';
import { Badge } from '../../components/common/Badge';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';
import { AlertCircle, Calendar, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';

interface DriverLedgerViewProps {
  driverId: string;
  driverName?: string;
  refreshToken?: number;
}

export const DriverLedgerView: React.FC<DriverLedgerViewProps> = ({
  driverId,
  driverName,
  refreshToken = 0,
}) => {
  const [ledger, setLedger] = useState<DriverLedgerResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [transactionType, setTransactionType] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const limit = 25;

  const fetchLedger = useCallback(async () => {
    if (!driverId) return;
    try {
      setLoading(true);
      setError(null);
      const data = await advanceApi.getDriverLedger(driverId, {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        transactionType: transactionType || undefined,
        page,
        limit,
      });
      setLedger(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load driver advance ledger from backend.');
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [driverId, startDate, endDate, transactionType, page, refreshToken]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const formatBalanceLabel = (valStr: string) => {
    const num = Number(valStr);
    if (num > 0) return `${formatCurrency(num)} Dr`;
    if (num < 0) return `${formatCurrency(Math.abs(num))} Cr (Company Owes)`;
    return `${formatCurrency(0)} (Settled)`;
  };

  if (error) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
          <span>{error}</span>
        </div>
        <button
          onClick={fetchLedger}
          className="px-3 py-1 bg-white border border-rose-300 rounded-lg font-semibold hover:bg-rose-100 flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-end justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase mb-1">
              From Date
            </label>
            <div className="relative">
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase mb-1">
              To Date (Cutoff)
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase mb-1">
              Transaction Type
            </label>
            <select
              value={transactionType}
              onChange={(e) => {
                setTransactionType(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
            >
              <option value="">All Confirmed Entries</option>
              <option value="advance_issued">Advance Issued</option>
              <option value="additional_advance">Additional Advance</option>
              <option value="trip_expense_approved">Approved Trip Expense</option>
              <option value="cash_return">Cash Return</option>
              <option value="payroll_recovery_credit">Payroll Recovery</option>
              <option value="reversal">Reversal</option>
              <option value="correction">Correction</option>
            </select>
          </div>
        </div>

        {(startDate || endDate || transactionType) && (
          <button
            onClick={() => {
              setStartDate('');
              setEndDate('');
              setTransactionType('');
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-100"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Summary Strip */}
      {ledger && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white p-3 rounded-xl border border-gray-200">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Opening Balance</span>
            <div className="text-sm font-bold text-gray-900 mt-0.5 font-mono">
              {formatBalanceLabel(ledger.summary.openingBalance)}
            </div>
          </div>
          <div className="bg-white p-3 rounded-xl border border-gray-200">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Advances Issued</span>
            <div className="text-sm font-bold text-gray-900 mt-0.5 font-mono">
              {formatCurrency(Number(ledger.summary.totalAdvancesIssued))}
            </div>
          </div>
          <div className="bg-white p-3 rounded-xl border border-gray-200">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Approved Expenses</span>
            <div className="text-sm font-bold text-emerald-700 mt-0.5 font-mono">
              {formatCurrency(Number(ledger.summary.totalApprovedExpenses))}
            </div>
            {ledger.summary.pendingExpensesCount > 0 && (
              <span className="text-[10px] text-amber-700 block">
                +{formatCurrency(Number(ledger.summary.pendingExpensesTotal))} pending ({ledger.summary.pendingExpensesCount})
              </span>
            )}
          </div>
          <div className="bg-white p-3 rounded-xl border border-gray-200">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Cash Returns</span>
            <div className="text-sm font-bold text-blue-700 mt-0.5 font-mono">
              {formatCurrency(Number(ledger.summary.totalCashReturns))}
            </div>
          </div>
          <div
            className={`p-3 rounded-xl border ${
              ledger.summary.balanceDirection === 'company_owes'
                ? 'bg-emerald-50 border-emerald-200'
                : ledger.summary.balanceDirection === 'driver_owes'
                ? 'bg-rose-50 border-rose-200'
                : 'bg-gray-50 border-gray-200'
            }`}
          >
            <span className="text-[10px] font-semibold text-gray-600 uppercase">
              {ledger.summary.balanceDirection === 'company_owes'
                ? 'Company Owes Driver'
                : 'Closing Balance'}
            </span>
            <div
              className={`text-sm font-bold mt-0.5 font-mono ${
                ledger.summary.balanceDirection === 'company_owes'
                  ? 'text-emerald-800'
                  : ledger.summary.balanceDirection === 'driver_owes'
                  ? 'text-rose-700'
                  : 'text-gray-700'
              }`}
            >
              {formatBalanceLabel(ledger.summary.closingBalance)}
            </div>
          </div>
        </div>
      )}

      {/* Discrepancy Notice if any */}
      {ledger && ledger.summary.discrepancies.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
          <div className="font-bold">Reconciliation Notice</div>
          {ledger.summary.discrepancies.map((d, i) => (
            <div key={i}>{d}</div>
          ))}
        </div>
      )}

      {/* Chronological Ledger Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-[11px] font-semibold text-gray-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Reference #</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Particulars</th>
                <th className="px-3 py-2.5">Trip #</th>
                <th className="px-3 py-2.5 text-right">Debit (₹)</th>
                <th className="px-3 py-2.5 text-right">Credit (₹)</th>
                <th className="px-3 py-2.5 text-right">Running Balance</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-400">
                    Loading continuous ledger for {driverName || 'driver'}...
                  </td>
                </tr>
              ) : !ledger || ledger.entries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-400">
                    No confirmed ledger entries found for the selected criteria.
                  </td>
                </tr>
              ) : (
                ledger.entries.map((entry: DriverLedgerEntry) => {
                  const debitNum = Number(entry.debit);
                  const creditNum = Number(entry.credit);
                  const balNum = Number(entry.runningBalance);
                  return (
                    <tr key={`${entry.sourceTable}-${entry.id}`} className="hover:bg-gray-50/70">
                      <td className="px-3 py-2 whitespace-nowrap text-gray-700">
                        {entry.sourceTable === 'trip_expenses'
                          ? formatDateTime(entry.transactionDate)
                          : formatDate(entry.transactionDate)}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-gray-900 whitespace-nowrap">
                        {entry.referenceNumber}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="capitalize px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-medium text-[11px]">
                          {entry.transactionType.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-gray-700 max-w-[240px] truncate" title={entry.particulars}>
                        {entry.particulars}
                      </td>
                      <td className="px-3 py-2 font-mono text-emerald-800 font-semibold whitespace-nowrap">
                        {entry.tripNumber || <span className="text-gray-400 font-sans">—</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-gray-900 whitespace-nowrap">
                        {debitNum > 0 ? formatCurrency(debitNum) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {creditNum > 0 ? formatCurrency(creditNum) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-bold whitespace-nowrap ${
                          balNum < 0 ? 'text-emerald-800' : balNum > 0 ? 'text-rose-700' : 'text-gray-600'
                        }`}
                      >
                        {formatBalanceLabel(entry.runningBalance)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge status={entry.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {ledger && ledger.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 border-t border-gray-200 text-xs text-gray-600">
            <span>
              Page {ledger.pagination.page} of {ledger.pagination.totalPages} ({ledger.pagination.total} entries)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded border border-gray-300 bg-white disabled:opacity-40 hover:bg-gray-100"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                disabled={page >= ledger.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1 rounded border border-gray-300 bg-white disabled:opacity-40 hover:bg-gray-100"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
