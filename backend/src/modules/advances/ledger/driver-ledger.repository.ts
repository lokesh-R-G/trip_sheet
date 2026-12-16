import { prisma, PrismaTransactionClient } from '../../../shared/database/prisma.js';
import { DriverAdvanceTransaction, TripExpense } from '@prisma/client';

export type LedgerAdvanceTransactionRow = DriverAdvanceTransaction & {
  trip: { id: string; tripNumber: string } | null;
  settlementAllocations: Array<{ id: string; allocatedAmount: any; status: string }>;
};

export type LedgerTripExpenseRow = TripExpense & {
  trip: { id: string; tripNumber: string; driverId: string };
};

export class DriverLedgerRepository {
  async fetchDriverLedgerSources(
    driverId: string,
    tx?: PrismaTransactionClient
  ): Promise<{
    transactions: LedgerAdvanceTransactionRow[];
    expenses: LedgerTripExpenseRow[];
  }> {
    const client = tx || prisma;

    const [transactions, expenses] = await Promise.all([
      client.driverAdvanceTransaction.findMany({
        where: {
          driverId,
          status: { not: 'cancelled' },
        },
        include: {
          trip: {
            select: { id: true, tripNumber: true },
          },
          settlementAllocations: {
            where: { status: 'active' },
            select: { id: true, allocatedAmount: true, status: true },
          },
        },
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      client.tripExpense.findMany({
        where: {
          trip: { driverId },
        },
        include: {
          trip: {
            select: { id: true, tripNumber: true, driverId: true },
          },
        },
        orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return { transactions, expenses };
  }

  async fetchBatchLedgerSources(driverIds: string[]): Promise<{
    transactions: LedgerAdvanceTransactionRow[];
    expenses: LedgerTripExpenseRow[];
  }> {
    if (driverIds.length === 0) {
      return { transactions: [], expenses: [] };
    }

    const [transactions, expenses] = await Promise.all([
      prisma.driverAdvanceTransaction.findMany({
        where: {
          driverId: { in: driverIds },
          status: { not: 'cancelled' },
        },
        include: {
          trip: {
            select: { id: true, tripNumber: true },
          },
          settlementAllocations: {
            where: { status: 'active' },
            select: { id: true, allocatedAmount: true, status: true },
          },
        },
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      prisma.tripExpense.findMany({
        where: {
          trip: { driverId: { in: driverIds } },
        },
        include: {
          trip: {
            select: { id: true, tripNumber: true, driverId: true },
          },
        },
        orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return { transactions, expenses };
  }
}

export const driverLedgerRepository = new DriverLedgerRepository();
