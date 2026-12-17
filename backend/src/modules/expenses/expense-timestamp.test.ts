import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SubmitTripExpenseSchema } from './expense.dto.js';
import { expenseService } from './expense.service.js';
import { prisma } from '../../shared/database/prisma.js';
import { driverLedgerEngine } from '../advances/ledger/driver-ledger.engine.js';
import { LedgerAdvanceTransactionRow, LedgerTripExpenseRow } from '../advances/ledger/driver-ledger.repository.js';

const basePayload = {
  tripId: '11111111-1111-4111-8111-111111111111',
  driverId: '22222222-2222-4222-8222-222222222222',
  category: 'tolls',
  description: 'Highway Toll',
  amount: 500,
  paymentMethod: 'cash',
};

describe('Expense Timestamp Validation, Persistence & Ledger Ordering', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts valid ISO-8601 timestamps with timezone offset, UTC Z, and explicit midnight', () => {
    expect(
      SubmitTripExpenseSchema.safeParse({ ...basePayload, expenseDate: '2026-12-16T10:30:00+05:30' }).success
    ).toBe(true);
    expect(
      SubmitTripExpenseSchema.safeParse({ ...basePayload, expenseDate: '2026-12-16T05:00:00Z' }).success
    ).toBe(true);
    expect(
      SubmitTripExpenseSchema.safeParse({ ...basePayload, expenseDate: '2026-12-16T00:00:00+05:30' }).success
    ).toBe(true);
  });

  it('rejects missing, null, empty, date-only, timezone-ambiguous, invalid calendar date, and invalid time', () => {
    const invalidInputs = [
      undefined,
      null,
      '',
      '2026-12-16',
      '2026-12-16T10:30:00',
      '2026-02-30T10:30:00Z',
      '2026-12-16T25:99:00Z',
      'not-a-date',
    ];

    for (const val of invalidInputs) {
      const res = SubmitTripExpenseSchema.safeParse({ ...basePayload, expenseDate: val });
      expect(res.success).toBe(false);
    }
  });

  it('ExpenseService.submitExpense persists exact supplied instant without server time fallback', async () => {
    vi.spyOn(prisma.trip, 'findUnique').mockResolvedValue({ id: basePayload.tripId, driverId: basePayload.driverId } as any);
    vi.spyOn(prisma.tripExpense, 'findFirst').mockResolvedValue(null);
    const createSpy = vi.spyOn(prisma.tripExpense, 'create').mockImplementation((async (args: any) => ({
      id: 'exp-1',
      ...args.data,
      trip: { id: basePayload.tripId, tripNumber: 'TRIP-1' },
    })) as any);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as any);

    const supplied = '2026-12-16T10:30:00+05:30';
    await expenseService.submitExpense({ ...basePayload, expenseDate: supplied }, 'operator');

    const persistedDate = new Date(createSpy.mock.calls[0][0].data.expenseDate);
    expect(persistedDate.toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });

  it('ExpenseService.reviewExpense (approve & adjust) does not overwrite expenseDate', async () => {
    vi.spyOn(prisma.tripExpense, 'findUnique').mockResolvedValue({
      id: 'exp-1',
      tripId: basePayload.tripId,
      amount: '500.00',
      approvalStatus: 'pending',
      approvedAmount: null,
      rejectionReason: null,
    } as any);
    vi.spyOn(prisma.tripSettlementRecord, 'findUnique').mockResolvedValue(null);

    const updateSpy = vi.fn().mockResolvedValue({
      id: 'exp-1',
      tripId: basePayload.tripId,
      approvalStatus: 'approved',
      approvedAmount: '450.00',
      trip: { id: basePayload.tripId, tripNumber: 'TRIP-1' },
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      return cb({
        $queryRaw: vi.fn().mockResolvedValue([]),
        trip: { findUnique: vi.fn().mockResolvedValue({ driverId: basePayload.driverId }) },
        tripExpense: { update: updateSpy, findMany: vi.fn().mockResolvedValue([]) },
        tripSettlementRecord: { findUnique: vi.fn().mockResolvedValue(null) },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      });
    });

    await expenseService.reviewExpense('exp-1', { action: 'adjust', adjustedAmount: 450 }, 'auditor');
    expect(updateSpy.mock.calls[0][0].data.expenseDate).toBeUndefined();
  });

  it('DriverLedgerEngine orders same-day expenses chronologically by actual expenseDate timestamp', () => {
    const transactions: LedgerAdvanceTransactionRow[] = [
      {
        id: 'tx-1',
        driverId: 'drv-1',
        tripId: null,
        referenceNumber: 'ADV-1',
        transactionDate: new Date('2026-12-16'),
        transactionType: 'advance_issued',
        advanceType: 'trip_advance',
        debitAmount: '10000' as any,
        creditAmount: '0' as any,
        currency: 'INR',
        status: 'active',
        paymentMethod: 'cash',
        reversalOfId: null,
        notes: null,
        createdBy: 'system',
        createdAt: new Date('2026-12-16T01:00:00Z'),
        trip: null,
        settlementAllocations: [],
      },
    ];

    // Refreshment occurred at 11:15 IST (05:45Z) but was entered BEFORE Toll which occurred at 08:30 IST (03:00Z)
    const expenses: LedgerTripExpenseRow[] = [
      {
        id: 'exp-refreshment',
        tripId: 'trip-1',
        driverId: 'drv-1',
        category: 'refreshments',
        description: 'Lunch',
        amount: '300' as any,
        expenseDate: new Date('2026-12-16T11:15:00+05:30'),
        paymentMethod: 'cash',
        vendorName: null,
        receiptReference: 'EXP-REF',
        fuelTopUpId: null,
        isSettlementEligible: true,
        submittedBy: 'op',
        approvalStatus: 'approved',
        approvedAmount: '300' as any,
        reviewer: 'aud',
        reviewNotes: null,
        rejectionReason: null,
        reviewedAt: new Date('2026-12-17T06:00:00Z'),
        createdAt: new Date('2026-12-17T04:00:00Z'),
        trip: { id: 'trip-1', tripNumber: 'T-1', driverId: 'drv-1' },
      },
      {
        id: 'exp-toll',
        tripId: 'trip-1',
        driverId: 'drv-1',
        category: 'tolls',
        description: 'Toll',
        amount: '500' as any,
        expenseDate: new Date('2026-12-16T08:30:00+05:30'),
        paymentMethod: 'cash',
        vendorName: null,
        receiptReference: 'EXP-TOLL',
        fuelTopUpId: null,
        isSettlementEligible: true,
        submittedBy: 'op',
        approvalStatus: 'approved',
        approvedAmount: '500' as any,
        reviewer: 'aud',
        reviewNotes: null,
        rejectionReason: null,
        reviewedAt: new Date('2026-12-17T06:00:00Z'),
        createdAt: new Date('2026-12-17T05:00:00Z'),
        trip: { id: 'trip-1', tripNumber: 'T-1', driverId: 'drv-1' },
      },
    ];

    const res = driverLedgerEngine.calculate(transactions, expenses);
    expect(res.entries.map((e) => e.referenceNumber)).toEqual(['ADV-1', 'EXP-TOLL', 'EXP-REF']);
    expect(res.entries.map((e) => e.runningBalance)).toEqual(['10000.00', '9500.00', '9200.00']);
  });
});
