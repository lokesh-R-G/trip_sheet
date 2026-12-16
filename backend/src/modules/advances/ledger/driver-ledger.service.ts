import { prisma, PrismaTransactionClient } from '../../../shared/database/prisma.js';
import { NotFoundError } from '../../../shared/errors/index.js';
import { driverLedgerRepository, DriverLedgerRepository } from './driver-ledger.repository.js';
import {
  driverLedgerEngine,
  DriverLedgerEngine,
  DriverLedgerEntry,
  DriverLedgerSummary,
} from './driver-ledger.engine.js';

export interface GetDriverLedgerOptions {
  startDate?: string;
  endDate?: string;
  tripId?: string;
  transactionType?: string;
  page?: number;
  limit?: number;
}

export interface DriverLedgerResponse {
  driverId: string;
  driverNumber: string;
  fullName: string;
  currency: string;
  period: {
    startDate: string | null;
    endDate: string | null;
    isHistoricalCutoff: boolean;
  };
  summary: DriverLedgerSummary;
  entries: DriverLedgerEntry[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export class DriverLedgerService {
  constructor(
    private readonly repo: DriverLedgerRepository = driverLedgerRepository,
    private readonly engine: DriverLedgerEngine = driverLedgerEngine
  ) {}

  async getDriverLedger(
    driverId: string,
    options: GetDriverLedgerOptions = {},
    tx?: PrismaTransactionClient
  ): Promise<DriverLedgerResponse> {
    const client = tx || prisma;
    const driver = await client.driver.findUnique({
      where: { id: driverId },
      select: { id: true, driverNumber: true, fullName: true },
    });

    if (!driver) {
      throw new NotFoundError('Driver', driverId);
    }

    const { transactions, expenses } = await this.repo.fetchDriverLedgerSources(driverId, tx);
    const result = this.engine.calculate(transactions, expenses, {
      startDate: options.startDate,
      endDate: options.endDate,
      tripId: options.tripId,
      transactionType: options.transactionType,
    });

    const page = Math.max(1, options.page || 1);
    const limit = Math.min(200, Math.max(1, options.limit || 50));
    const total = result.entries.length;
    const skip = (page - 1) * limit;
    const paginatedEntries = result.entries.slice(skip, skip + limit);

    return {
      driverId: driver.id,
      driverNumber: driver.driverNumber,
      fullName: driver.fullName,
      currency: 'INR',
      period: {
        startDate: options.startDate || null,
        endDate: options.endDate || null,
        isHistoricalCutoff: Boolean(options.endDate),
      },
      summary: result.summary,
      entries: paginatedEntries,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getDriverSummary(
    driverId: string,
    tx?: PrismaTransactionClient
  ): Promise<DriverLedgerSummary & { driverId: string }> {
    const ledger = await this.getDriverLedger(driverId, { page: 1, limit: 1 }, tx);
    return {
      driverId,
      ...ledger.summary,
    };
  }

  /**
   * Batch computes confirmed net outstanding balance for multiple drivers in 2 queries (no N+1).
   */
  async getDriverBalancesMap(driverIds: string[]): Promise<Map<string, DriverLedgerSummary>> {
    const map = new Map<string, DriverLedgerSummary>();
    if (driverIds.length === 0) return map;

    const { transactions, expenses } = await this.repo.fetchBatchLedgerSources(driverIds);

    for (const driverId of driverIds) {
      const driverTx = transactions.filter((t) => t.driverId === driverId);
      const driverExp = expenses.filter((e) => e.trip.driverId === driverId);
      const calc = this.engine.calculate(driverTx, driverExp);
      map.set(driverId, calc.summary);
    }

    return map;
  }
}

export const driverLedgerService = new DriverLedgerService();
