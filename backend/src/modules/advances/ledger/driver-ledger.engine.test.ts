import { describe, it, expect } from 'vitest';
import { driverLedgerEngine } from './driver-ledger.engine.js';
import { LedgerAdvanceTransactionRow, LedgerTripExpenseRow } from './driver-ledger.repository.js';

function makeTx(overrides: Partial<LedgerAdvanceTransactionRow>): LedgerAdvanceTransactionRow {
  return {
    id: 'tx-1',
    driverId: 'drv-1',
    tripId: null,
    referenceNumber: 'ADV-001',
    transactionDate: new Date('2026-12-01'),
    transactionType: 'advance_issued',
    advanceType: 'trip_advance',
    debitAmount: '0' as any,
    creditAmount: '0' as any,
    currency: 'INR',
    status: 'active',
    paymentMethod: 'cash',
    reversalOfId: null,
    notes: null,
    createdBy: 'system',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    trip: null,
    settlementAllocations: [],
    ...overrides,
  };
}

function makeExp(overrides: Partial<LedgerTripExpenseRow>): LedgerTripExpenseRow {
  return {
    id: 'exp-1',
    tripId: 'trip-1',
    driverId: 'drv-1',
    category: 'Tolls',
    description: 'Highway Toll',
    amount: '1000' as any,
    expenseDate: new Date('2026-12-02'),
    paymentMethod: 'cash',
    vendorName: null,
    receiptReference: 'REC-1',
    fuelTopUpId: null,
    isSettlementEligible: true,
    submittedBy: 'driver',
    approvalStatus: 'approved',
    approvedAmount: '1000' as any,
    reviewer: 'auditor',
    reviewNotes: null,
    rejectionReason: null,
    reviewedAt: new Date('2026-12-02T12:00:00Z'),
    createdAt: new Date('2026-12-02T11:00:00Z'),
    trip: { id: 'trip-1', tripNumber: 'TRIP-001', driverId: 'drv-1' },
    ...overrides,
  };
}

describe('DriverLedgerEngine (Stage 2 Unit Tests)', () => {
  it('computes the mandatory multi-trip carry-forward scenario accurately (₹3,000.00 closing)', () => {
    const transactions: LedgerAdvanceTransactionRow[] = [
      makeTx({
        id: 'tx-adv1',
        referenceNumber: 'ADV-1001',
        transactionDate: new Date('2026-12-01'),
        transactionType: 'advance_issued',
        debitAmount: '10000' as any,
        createdAt: new Date('2026-12-01T08:00:00Z'),
      }),
      makeTx({
        id: 'tx-adv2',
        referenceNumber: 'ADV-1002',
        transactionDate: new Date('2026-12-05'),
        transactionType: 'additional_advance',
        debitAmount: '3000' as any,
        createdAt: new Date('2026-12-05T08:00:00Z'),
      }),
      makeTx({
        id: 'tx-ret1',
        referenceNumber: 'RET-1001',
        transactionDate: new Date('2026-12-08'),
        transactionType: 'cash_return',
        creditAmount: '1000' as any,
        createdAt: new Date('2026-12-08T08:00:00Z'),
      }),
    ];

    const expenses: LedgerTripExpenseRow[] = [
      makeExp({
        id: 'exp-1',
        tripId: 'trip-1',
        trip: { id: 'trip-1', tripNumber: 'TRIP-001', driverId: 'drv-1' },
        expenseDate: new Date('2026-12-02'),
        amount: '3000' as any,
        approvedAmount: '3000' as any,
      }),
      makeExp({
        id: 'exp-2',
        tripId: 'trip-2',
        trip: { id: 'trip-2', tripNumber: 'TRIP-002', driverId: 'drv-1' },
        expenseDate: new Date('2026-12-04'),
        amount: '2000' as any,
        approvedAmount: '2000' as any,
      }),
      makeExp({
        id: 'exp-3',
        tripId: 'trip-3',
        trip: { id: 'trip-3', tripNumber: 'TRIP-003', driverId: 'drv-1' },
        expenseDate: new Date('2026-12-06'),
        amount: '4000' as any,
        approvedAmount: '4000' as any,
      }),
    ];

    const res = driverLedgerEngine.calculate(transactions, expenses);
    expect(res.entries.map((e) => e.runningBalance)).toEqual([
      '10000.00',
      '7000.00',
      '5000.00',
      '8000.00',
      '4000.00',
      '3000.00',
    ]);
    expect(res.summary.closingBalance).toBe('3000.00');
    expect(res.summary.totalAdvancesIssued).toBe('13000.00');
    expect(res.summary.totalApprovedExpenses).toBe('9000.00');
    expect(res.summary.totalCashReturns).toBe('1000.00');
    expect(res.summary.balanceDirection).toBe('driver_owes');
  });

  it('excludes pending and rejected expenses from confirmed balance while tracking pending total', () => {
    const transactions = [
      makeTx({ id: 'tx-1', debitAmount: '5000' as any }),
    ];
    const expenses = [
      makeExp({ id: 'exp-app', amount: '1200' as any, approvedAmount: '1000' as any, approvalStatus: 'approved' }),
      makeExp({ id: 'exp-pen', amount: '800' as any, approvedAmount: null, approvalStatus: 'pending' }),
      makeExp({ id: 'exp-rej', amount: '500' as any, approvedAmount: '0' as any, approvalStatus: 'rejected' }),
    ];

    const res = driverLedgerEngine.calculate(transactions, expenses);
    expect(res.summary.closingBalance).toBe('4000.00');
    expect(res.summary.pendingExpensesTotal).toBe('800.00');
    expect(res.summary.pendingExpensesCount).toBe(1);
  });

  it('preserves negative balances (company_owes) without clamping to zero', () => {
    const transactions = [
      makeTx({ id: 'tx-1', debitAmount: '5000' as any }),
    ];
    const expenses = [
      makeExp({ id: 'exp-1', amount: '7000' as any, approvedAmount: '7000' as any, approvalStatus: 'approved' }),
    ];

    const res = driverLedgerEngine.calculate(transactions, expenses);
    expect(res.summary.closingBalance).toBe('-2000.00');
    expect(res.summary.balanceDirection).toBe('company_owes');
    expect(res.summary.availableUnallocatedBalance).toBe('0.00');
  });

  it('nets reversed debit and reversal credit to zero without double-reversing', () => {
    const transactions = [
      makeTx({
        id: 'tx-orig',
        referenceNumber: 'ADV-100',
        debitAmount: '10000' as any,
        status: 'reversed',
        createdAt: new Date('2026-12-01T08:00:00Z'),
      }),
      makeTx({
        id: 'tx-rev',
        referenceNumber: 'REV-100',
        transactionType: 'reversal',
        creditAmount: '10000' as any,
        reversalOfId: 'tx-orig',
        status: 'active',
        createdAt: new Date('2026-12-01T09:00:00Z'),
      }),
    ];

    const res = driverLedgerEngine.calculate(transactions, []);
    expect(res.summary.closingBalance).toBe('0.00');
    expect(res.summary.balanceDirection).toBe('settled');
  });

  it('nets reversed cash_return (credit) and its reversal (debit) to zero', () => {
    const transactions = [
      makeTx({
        id: 'tx-adv',
        referenceNumber: 'ADV-1',
        debitAmount: '5000' as any,
        createdAt: new Date('2026-12-01T08:00:00Z'),
      }),
      makeTx({
        id: 'tx-ret',
        referenceNumber: 'RET-1',
        transactionType: 'cash_return',
        creditAmount: '1000' as any,
        status: 'reversed',
        createdAt: new Date('2026-12-02T08:00:00Z'),
      }),
      makeTx({
        id: 'tx-ret-rev',
        referenceNumber: 'REV-RET-1',
        transactionType: 'reversal',
        debitAmount: '1000' as any,
        reversalOfId: 'tx-ret',
        status: 'active',
        createdAt: new Date('2026-12-02T09:00:00Z'),
      }),
    ];

    const res = driverLedgerEngine.calculate(transactions, []);
    expect(res.summary.closingBalance).toBe('5000.00');
  });

  it('flags legacy expense_settlement_credit without double-counting against trip_expenses', () => {
    const transactions = [
      makeTx({ id: 'tx-adv', debitAmount: '5000' as any }),
      makeTx({
        id: 'tx-legacy',
        referenceNumber: 'LEG-EXP-1',
        transactionType: 'expense_settlement_credit',
        creditAmount: '2000' as any,
      }),
    ];
    const expenses = [
      makeExp({ id: 'exp-1', amount: '2000' as any, approvedAmount: '2000' as any }),
    ];

    const res = driverLedgerEngine.calculate(transactions, expenses);
    expect(res.summary.closingBalance).toBe('3000.00');
    expect(res.summary.discrepancies.length).toBe(1);
    expect(res.summary.discrepancies[0]).toContain('LEG-EXP-1');
  });

  it('computes accurate opening/closing balances for date-range queries and preserves running balance when trip-filtered', () => {
    const transactions = [
      makeTx({
        id: 'tx-1',
        transactionDate: new Date('2026-11-28'),
        debitAmount: '10000' as any,
      }),
      makeTx({
        id: 'tx-2',
        transactionDate: new Date('2026-12-05'),
        transactionType: 'additional_advance',
        debitAmount: '2000' as any,
      }),
    ];
    const expenses = [
      makeExp({
        id: 'exp-1',
        tripId: 'trip-1',
        trip: { id: 'trip-1', tripNumber: 'T1', driverId: 'drv-1' },
        expenseDate: new Date('2026-12-02'),
        amount: '3000' as any,
        approvedAmount: '3000' as any,
      }),
      makeExp({
        id: 'exp-2',
        tripId: 'trip-2',
        trip: { id: 'trip-2', tripNumber: 'T2', driverId: 'drv-1' },
        expenseDate: new Date('2026-12-10'),
        amount: '1500' as any,
        approvedAmount: '1500' as any,
      }),
    ];

    const periodRes = driverLedgerEngine.calculate(transactions, expenses, {
      startDate: '2026-12-01',
      endDate: '2026-12-06',
    });
    expect(periodRes.summary.openingBalance).toBe('10000.00');
    expect(periodRes.summary.closingBalance).toBe('9000.00');
    expect(periodRes.entries.length).toBe(2);

    const tripFiltered = driverLedgerEngine.calculate(transactions, expenses, {
      tripId: 'trip-2',
    });
    expect(tripFiltered.entries.length).toBe(1);
    expect(tripFiltered.entries[0].runningBalance).toBe('7500.00');
    expect(tripFiltered.summary.closingBalance).toBe('7500.00');
  });
});
