import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '../../../shared/database/prisma.js';
import { advanceService } from '../advance.service.js';
import { expenseService } from '../../expenses/expense.service.js';
import { settlementService } from '../../settlement/settlement.service.js';
import { driverLedgerService } from './driver-ledger.service.js';
import { DomainValidationError } from '../../../shared/errors/index.js';

describe('Stage 3 Service-Level Financial Integrity (Isolated Mocks)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks direct creation of expense_settlement_credit to prevent double-counting', async () => {
    await expect(
      advanceService.createTransaction(
        {
          driverId: '11111111-1111-1111-1111-111111111111',
          referenceNumber: 'EXP-CRED-1',
          transactionDate: '2026-12-01',
          transactionType: 'expense_settlement_credit',
          amount: 500,
          paymentMethod: 'cash',
        },
        'tester'
      )
    ).rejects.toThrow(DomainValidationError);
  });

  it('rejects excessive cash_return beyond driver outstanding ledger balance', async () => {
    vi.spyOn(prisma.driver, 'findUnique').mockResolvedValue({ id: 'drv-1', driverNumber: 'D1' } as any);
    vi.spyOn(prisma.driverAdvanceTransaction, 'findUnique').mockResolvedValue(null);
    vi.spyOn(driverLedgerService, 'getDriverSummary').mockResolvedValue({
      driverId: 'drv-1',
      openingBalance: '0.00',
      totalDebits: '5000.00',
      totalAdvancesIssued: '5000.00',
      totalApprovedExpenses: '3000.00',
      totalCashReturns: '0.00',
      totalPayrollRecoveries: '0.00',
      totalAdjustments: '0.00',
      totalCredits: '3000.00',
      closingBalance: '2000.00',
      netOutstandingBalance: '2000.00',
      totalAllocatedToTrips: '0.00',
      availableUnallocatedBalance: '2000.00',
      pendingExpensesTotal: '0.00',
      pendingExpensesCount: 0,
      balanceDirection: 'driver_owes',
      discrepancies: [],
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      const mockTx = {
        $queryRaw: vi.fn().mockResolvedValue([{ id: 'drv-1' }]),
        driverAdvanceTransaction: { update: vi.fn(), create: vi.fn() },
      };
      return cb(mockTx);
    });

    await expect(
      advanceService.createTransaction(
        {
          driverId: 'drv-1',
          referenceNumber: 'RET-EXCESS',
          transactionDate: '2026-12-05',
          transactionType: 'cash_return',
          amount: 2500,
          paymentMethod: 'cash',
        },
        'tester'
      )
    ).rejects.toThrow(/exceeds driver's outstanding advance balance/);
  });

  it('preserves original TripExpense.amount when action is adjust (DEF-07)', async () => {
    vi.spyOn(prisma.tripExpense, 'findUnique').mockResolvedValue({
      id: 'exp-1',
      tripId: 'trip-1',
      amount: '1500.00',
      approvalStatus: 'pending',
      approvedAmount: null,
      rejectionReason: null,
    } as any);
    vi.spyOn(prisma.tripSettlementRecord, 'findUnique').mockResolvedValue(null);

    const updateSpy = vi.fn().mockResolvedValue({
      id: 'exp-1',
      tripId: 'trip-1',
      amount: '1500.00',
      approvedAmount: '1200.00',
      approvalStatus: 'approved',
      trip: { id: 'trip-1', tripNumber: 'TRIP-1' },
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      const mockTx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        trip: { findUnique: vi.fn().mockResolvedValue({ driverId: 'drv-1' }) },
        tripExpense: {
          update: updateSpy,
          findMany: vi.fn().mockResolvedValue([]),
        },
        tripSettlementRecord: { findUnique: vi.fn().mockResolvedValue(null) },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      return cb(mockTx);
    });

    await expenseService.reviewExpense(
      'exp-1',
      { action: 'adjust', adjustedAmount: 1200 },
      'auditor'
    );

    const updateCallArg = updateSpy.mock.calls[0][0];
    expect(updateCallArg.data.amount).toBeUndefined();
    expect(updateCallArg.data.approvedAmount.toString()).toBe('1200');
  });

  it('rejects trip-linked cash return on a finalized settlement (DEF-06)', async () => {
    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      const mockTx = {
        trip: { findUnique: vi.fn().mockResolvedValue({ id: 'trip-1', driverId: 'drv-1' }) },
        tripSettlementRecord: {
          findUnique: vi.fn().mockResolvedValue({ tripId: 'trip-1', isFinalized: true }),
        },
      };
      return cb(mockTx);
    });

    await expect(
      settlementService.recordCashReturn(
        'trip-1',
        {
          amount: 500,
          referenceNumber: 'RET-FIN',
          transactionDate: '2026-12-05',
          paymentMethod: 'cash',
        },
        'tester'
      )
    ).rejects.toThrow(/settlement is finalized/);
  });
});
