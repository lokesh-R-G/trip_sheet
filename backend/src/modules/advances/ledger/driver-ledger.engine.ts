import { dec, DecimalValue } from '../../../shared/decimal/index.js';
import { LedgerAdvanceTransactionRow, LedgerTripExpenseRow } from './driver-ledger.repository.js';

export type BalanceDirection = 'driver_owes' | 'company_owes' | 'settled';

export interface DriverLedgerEntry {
  id: string;
  sourceTable: 'driver_advance_transactions' | 'trip_expenses';
  transactionDate: string; // YYYY-MM-DD
  createdAt: string;
  referenceNumber: string;
  transactionType: string;
  particulars: string;
  tripId: string | null;
  tripNumber: string | null;
  debit: string;
  credit: string;
  runningBalance: string;
  status: string;
  affectsConfirmedBalance: boolean;
}

export interface DriverLedgerSummary {
  openingBalance: string;
  totalDebits: string;
  totalAdvancesIssued: string;
  totalApprovedExpenses: string;
  totalCashReturns: string;
  totalPayrollRecoveries: string;
  totalAdjustments: string;
  totalCredits: string;
  closingBalance: string;
  netOutstandingBalance: string;
  totalAllocatedToTrips: string;
  availableUnallocatedBalance: string;
  pendingExpensesTotal: string;
  pendingExpensesCount: number;
  balanceDirection: BalanceDirection;
  discrepancies: string[];
}

export interface DriverLedgerCalculationOptions {
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD (historical cutoff)
  tripId?: string;
  transactionType?: string;
}

export interface DriverLedgerCalculationResult {
  summary: DriverLedgerSummary;
  entries: DriverLedgerEntry[];
  allPeriodEntriesCount: number;
}

interface NormalizedTimelineItem {
  id: string;
  sourceTable: 'driver_advance_transactions' | 'trip_expenses';
  dateKey: string; // YYYY-MM-DD for period windowing
  displayDate: string; // YYYY-MM-DD for advances, full ISO for expenses
  sortTimestampMs: number;
  createdAtMs: number;
  createdAtIso: string;
  referenceNumber: string;
  transactionType: string;
  particulars: string;
  tripId: string | null;
  tripNumber: string | null;
  debit: DecimalValue;
  credit: DecimalValue;
  status: string;
  categoryBucket:
    | 'advance'
    | 'expense'
    | 'cash_return'
    | 'payroll_recovery'
    | 'adjustment'
    | 'legacy_expense_credit';
}

function toDateKey(d: Date | string): string {
  const dateObj = typeof d === 'string' ? new Date(d) : d;
  return dateObj.toISOString().split('T')[0];
}

export class DriverLedgerEngine {
  /**
   * Pure deterministic driver-level ledger calculation.
   *
   * Reversal accounting rule:
   * - Both original transactions (status = 'active' or 'reversed') and their
   *   corresponding reversal/correction rows are included in the timeline
   *   (only status = 'cancelled' is excluded).
   * - Because a debit reversal writes to creditAmount and a credit reversal writes
   *   to debitAmount, original + reversal net cleanly to 0 without double-reversal.
   *
   * Duplicate expense rule:
   * - Approved settlement-eligible TripExpenses are credited directly from trip_expenses.
   * - Historical `expense_settlement_credit` rows in driver_advance_transactions are
   *   flagged as discrepancies rather than double-subtracted.
   */
  public calculate(
    transactions: LedgerAdvanceTransactionRow[],
    expenses: LedgerTripExpenseRow[],
    options: DriverLedgerCalculationOptions = {}
  ): DriverLedgerCalculationResult {
    const discrepancies: string[] = [];
    const timeline: NormalizedTimelineItem[] = [];

    let totalAllocatedToTrips = dec(0);
    let pendingExpensesTotal = dec(0);
    let pendingExpensesCount = 0;

    // 1. Normalize driver_advance_transactions
    for (const tx of transactions) {
      if (tx.status === 'cancelled') continue;

      const debit = dec(tx.debitAmount);
      const credit = dec(tx.creditAmount);

      if (tx.status === 'active' && tx.settlementAllocations) {
        for (const alloc of tx.settlementAllocations) {
          if (alloc.status === 'active') {
            totalAllocatedToTrips = totalAllocatedToTrips.plus(dec(alloc.allocatedAmount));
          }
        }
      }

      if (tx.transactionType === 'expense_settlement_credit') {
        discrepancies.push(
          `Legacy expense_settlement_credit transaction ${tx.referenceNumber} (₹${credit.toFixed(2)}) detected; excluded from confirmed expense sum to prevent double-counting against trip_expenses.`
        );
        continue;
      }

      let categoryBucket: NormalizedTimelineItem['categoryBucket'] = 'adjustment';
      if (
        tx.transactionType === 'advance_issued' ||
        tx.transactionType === 'additional_advance' ||
        tx.transactionType === 'driver_disbursement'
      ) {
        categoryBucket = 'advance';
      } else if (tx.transactionType === 'cash_return') {
        categoryBucket = 'cash_return';
      } else if (tx.transactionType === 'payroll_recovery_credit') {
        categoryBucket = 'payroll_recovery';
      }

      const particularsParts = [
        tx.advanceType ? tx.advanceType.replace(/_/g, ' ') : tx.transactionType.replace(/_/g, ' '),
        tx.paymentMethod ? `via ${tx.paymentMethod}` : '',
        tx.notes ? `— ${tx.notes}` : '',
      ].filter(Boolean);

      timeline.push({
        id: tx.id,
        sourceTable: 'driver_advance_transactions',
        dateKey: toDateKey(tx.transactionDate),
        displayDate: toDateKey(tx.transactionDate),
        sortTimestampMs: new Date(tx.transactionDate).getTime(),
        createdAtMs: new Date(tx.createdAt).getTime(),
        createdAtIso: new Date(tx.createdAt).toISOString(),
        referenceNumber: tx.referenceNumber,
        transactionType: tx.transactionType,
        particulars: particularsParts.join(' '),
        tripId: tx.tripId || null,
        tripNumber: tx.trip?.tripNumber || null,
        debit,
        credit,
        status: tx.status,
        categoryBucket,
      });
    }

    // 2. Normalize trip_expenses
    for (const exp of expenses) {
      if (exp.driverId && exp.driverId !== exp.trip.driverId) {
        discrepancies.push(
          `Expense ${exp.id} on trip ${exp.trip.tripNumber} has mismatched driverId (${exp.driverId} vs trip driver ${exp.trip.driverId}).`
        );
      }

      const expDateKey = toDateKey(exp.expenseDate);
      if (options.endDate && expDateKey > options.endDate) {
        continue;
      }

      if (exp.approvalStatus === 'pending' || exp.approvalStatus === 'returned_for_correction') {
        pendingExpensesTotal = pendingExpensesTotal.plus(dec(exp.amount));
        pendingExpensesCount += 1;
        continue;
      }

      if (exp.approvalStatus !== 'approved' || !exp.isSettlementEligible) {
        continue;
      }

      const confirmedAmount = exp.approvedAmount !== null && exp.approvedAmount !== undefined
        ? dec(exp.approvedAmount)
        : dec(exp.amount);

      const expDateObj = new Date(exp.expenseDate);
      timeline.push({
        id: exp.id,
        sourceTable: 'trip_expenses',
        dateKey: expDateKey,
        displayDate: expDateObj.toISOString(),
        sortTimestampMs: expDateObj.getTime(),
        createdAtMs: new Date(exp.createdAt).getTime(),
        createdAtIso: new Date(exp.createdAt).toISOString(),
        referenceNumber: exp.receiptReference || `EXP-${exp.id.slice(0, 8).toUpperCase()}`,
        transactionType: 'trip_expense_approved',
        particulars: `${exp.category}: ${exp.description}`,
        tripId: exp.tripId,
        tripNumber: exp.trip.tripNumber,
        debit: dec(0),
        credit: confirmedAmount,
        status: exp.approvalStatus,
        categoryBucket: 'expense',
      });
    }

    // 3. Deterministic chronological sort: dateKey ASC, occurrence timestamp ASC, createdAt ASC, id ASC
    timeline.sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      if (a.sortTimestampMs !== b.sortTimestampMs) return a.sortTimestampMs - b.sortTimestampMs;
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.id.localeCompare(b.id);
    });

    // 4. Compute full chronological running balance before display filtering/pagination
    let openingBalance = dec(0);
    let runningBalance = dec(0);

    let totalDebits = dec(0);
    let totalAdvancesIssued = dec(0);
    let totalApprovedExpenses = dec(0);
    let totalCashReturns = dec(0);
    let totalPayrollRecoveries = dec(0);
    let totalAdjustments = dec(0);
    let totalCredits = dec(0);

    const periodEntries: DriverLedgerEntry[] = [];

    for (const item of timeline) {
      if (options.endDate && item.dateKey > options.endDate) {
        continue;
      }

      runningBalance = runningBalance.plus(item.debit).minus(item.credit);

      // Entries strictly before startDate roll into openingBalance
      if (options.startDate && item.dateKey < options.startDate) {
        openingBalance = runningBalance;
        continue;
      }

      totalDebits = totalDebits.plus(item.debit);
      totalCredits = totalCredits.plus(item.credit);

      switch (item.categoryBucket) {
        case 'advance':
          totalAdvancesIssued = totalAdvancesIssued.plus(item.debit);
          break;
        case 'expense':
          totalApprovedExpenses = totalApprovedExpenses.plus(item.credit);
          break;
        case 'cash_return':
          totalCashReturns = totalCashReturns.plus(item.credit);
          break;
        case 'payroll_recovery':
          totalPayrollRecoveries = totalPayrollRecoveries.plus(item.credit);
          break;
        case 'adjustment':
          totalAdjustments = totalAdjustments.plus(item.debit).minus(item.credit);
          break;
      }

      periodEntries.push({
        id: item.id,
        sourceTable: item.sourceTable,
        transactionDate: item.displayDate,
        createdAt: item.createdAtIso,
        referenceNumber: item.referenceNumber,
        transactionType: item.transactionType,
        particulars: item.particulars,
        tripId: item.tripId,
        tripNumber: item.tripNumber,
        debit: item.debit.toFixed(2),
        credit: item.credit.toFixed(2),
        runningBalance: runningBalance.toFixed(2),
        status: item.status,
        affectsConfirmedBalance: true,
      });
    }

    const closingBalance = runningBalance;

    let balanceDirection: BalanceDirection = 'settled';
    if (closingBalance.greaterThan(dec(0))) {
      balanceDirection = 'driver_owes';
    } else if (closingBalance.lessThan(dec(0))) {
      balanceDirection = 'company_owes';
    }

    // Available unallocated = max(0, closingBalance - active trip reservations)
    // Wait: if expenses were already consumed on a trip that still holds an active allocation,
    // we do not double-subtract expenses against reservations; we clamp availableUnallocated >= 0.
    const availableUnallocated = closingBalance.minus(totalAllocatedToTrips);

    // 5. Apply display filters (tripId / transactionType) without changing driver runningBalance
    const filteredEntries = periodEntries.filter((entry) => {
      if (options.tripId && entry.tripId !== options.tripId) return false;
      if (options.transactionType && entry.transactionType !== options.transactionType) return false;
      return true;
    });

    return {
      summary: {
        openingBalance: openingBalance.toFixed(2),
        totalDebits: totalDebits.toFixed(2),
        totalAdvancesIssued: totalAdvancesIssued.toFixed(2),
        totalApprovedExpenses: totalApprovedExpenses.toFixed(2),
        totalCashReturns: totalCashReturns.toFixed(2),
        totalPayrollRecoveries: totalPayrollRecoveries.toFixed(2),
        totalAdjustments: totalAdjustments.toFixed(2),
        totalCredits: totalCredits.toFixed(2),
        closingBalance: closingBalance.toFixed(2),
        netOutstandingBalance: closingBalance.toFixed(2),
        totalAllocatedToTrips: totalAllocatedToTrips.toFixed(2),
        availableUnallocatedBalance: availableUnallocated.greaterThan(dec(0))
          ? availableUnallocated.toFixed(2)
          : '0.00',
        pendingExpensesTotal: pendingExpensesTotal.toFixed(2),
        pendingExpensesCount,
        balanceDirection,
        discrepancies,
      },
      entries: filteredEntries,
      allPeriodEntriesCount: periodEntries.length,
    };
  }
}

export const driverLedgerEngine = new DriverLedgerEngine();
