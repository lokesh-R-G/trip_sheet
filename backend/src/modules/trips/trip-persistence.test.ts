import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prisma } from '../../shared/database/prisma.js';
import { tripRepository } from './trip.repository.js';
import { tripLifecycleService } from './lifecycle/trip-lifecycle.service.js';
import { tripFuelRecordService } from '../fuel/consumption/trip-fuel-record.service.js';

describe('PERSIST-01 & PERSIST-02: Trip Child Persistence & Retrieval Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('TripRepository.findById and findMany include fuelRecord, additions, expenses, settlementRecord, and fuelDeduction', async () => {
    const findUniqueSpy = vi.spyOn(prisma.trip, 'findUnique').mockResolvedValue(null);
    const findManySpy = vi.spyOn(prisma.trip, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.trip, 'count').mockResolvedValue(0);

    await tripRepository.findById('11111111-1111-1111-1111-111111111111');
    await tripRepository.findMany({ page: 1, limit: 10 });

    const byIdInclude = (findUniqueSpy.mock.calls[0][0] as any).include;
    expect(byIdInclude.fuelRecord).toBeDefined();
    expect(byIdInclude.fuelRecord.include.additions).toBeDefined();
    expect(byIdInclude.expenses).toBeDefined();
    expect(byIdInclude.settlementRecord).toBeDefined();
    expect(byIdInclude.fuelDeduction).toBeDefined();

    const manyInclude = (findManySpy.mock.calls[0][0] as any).include;
    expect(manyInclude.fuelRecord).toBeDefined();
    expect(manyInclude.expenses).toBeDefined();
    expect(manyInclude.settlementRecord).toBeDefined();
    expect(manyInclude.fuelDeduction).toBeDefined();
  });

  it('TripLifecycleService.getTripById serializes persisted fuel, additions, and expenses including zero quantities', async () => {
    const now = new Date('2026-12-16T10:00:00Z');
    vi.spyOn(tripRepository, 'findById').mockResolvedValue({
      id: 'trip-1',
      tripNumber: 'TRIP-2026-0099',
      driverId: 'drv-1',
      vehicleId: 'veh-1',
      startDate: now,
      endDate: null,
      startingLocation: 'Chennai',
      finalDestination: 'Bengaluru',
      purpose: 'Freight',
      status: 'completed',
      notes: null,
      version: 2,
      createdAt: now,
      updatedAt: now,
      driver: { fullName: 'Ramesh', driverNumber: 'DRV-1' },
      vehicle: { registrationNumber: 'TN-01-AA-1234', latestOdometer: 10000 },
      odometerRecord: null,
      routeSegments: [],
      fuelRecord: {
        id: 'fuel-1',
        tripId: 'trip-1',
        openingFuelQuantity: '200.00' as any,
        fuelAddedDuringTrip: '50.00' as any,
        closingFuelQuantity: '0.00' as any,
        calculatedConsumption: '250.00' as any,
        manuallyReportedLitres: null,
        acceptedFuelLitres: '250.00' as any,
        measurementMethod: 'calculated_balance',
        calculationStatus: 'verified',
        calculationVersion: 2,
        discrepancyFlag: false,
        discrepancyDetails: null,
        tripMileageKmPerLitre: '4.00' as any,
        mileageStatus: 'valid',
        additions: [
          {
            id: 'add-1',
            tripFuelRecordId: 'fuel-1',
            fuelTopUpId: null,
            litres: '50.00' as any,
            source: 'fuel_station',
            receiptReference: null,
            additionDateTime: now,
            verified: true,
            notes: null,
            createdAt: now,
          },
        ],
      },
      expenses: [
        {
          id: 'exp-1',
          tripId: 'trip-1',
          driverId: 'drv-1',
          category: 'tolls',
          description: 'Highway Toll',
          amount: '500.00' as any,
          expenseDate: new Date('2026-12-16'),
          paymentMethod: 'cash',
          vendorName: null,
          receiptReference: null,
          fuelTopUpId: null,
          isSettlementEligible: true,
          submittedBy: 'OperationsOfficer',
          approvalStatus: 'pending',
          approvedAmount: null,
          reviewer: null,
          reviewNotes: null,
          rejectionReason: null,
          reviewedAt: null,
          createdAt: now,
        },
      ],
      settlementRecord: null,
      fuelDeduction: null,
    });

    const dto = await tripLifecycleService.getTripById('trip-1');
    expect(dto.fuel).not.toBeNull();
    expect(dto.fuel.openingFuelQuantity).toBe('200.00');
    expect(dto.fuel.closingFuelQuantity).toBe('0.00');
    expect(dto.fuel.additions.length).toBe(1);
    expect(dto.fuel.additions[0].litres).toBe('50.00');
    expect(dto.expenses?.length).toBe(1);
    expect(dto.expenses?.[0].amount).toBe('500.00');
    expect(dto.expenses?.[0].approvalStatus).toBe('pending');
  });

  it('TripFuelRecordService.saveFuelRecord preserves valid zero opening/closing fuel quantities', async () => {
    vi.spyOn(prisma.trip, 'findUnique').mockResolvedValue({
      id: 'trip-z',
      tripNumber: 'TRIP-Z',
      odometerRecord: null,
      fuelRecord: null,
    } as any);

    const upsertSpy = vi.fn().mockResolvedValue({
      id: 'fuel-z',
      tripId: 'trip-z',
      openingFuelQuantity: '0.00',
      closingFuelQuantity: '0.00',
      fuelAddedDuringTrip: '0.00',
      calculatedConsumption: '0.00',
      manuallyReportedLitres: null,
      acceptedFuelLitres: '0.00',
      measurementMethod: 'calculated_balance',
      calculationStatus: 'verified',
      calculationVersion: 1,
      discrepancyFlag: false,
      discrepancyDetails: null,
      tripMileageKmPerLitre: null,
      mileageStatus: 'unavailable',
      additions: [],
    });

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      return cb({
        tripFuelRecord: { upsert: upsertSpy },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      });
    });

    await tripFuelRecordService.saveFuelRecord(
      'trip-z',
      { openingFuelQuantity: 0, closingFuelQuantity: 0, measurementMethod: 'calculated_balance' },
      'tester'
    );

    const createArg = upsertSpy.mock.calls[0][0].create;
    expect(createArg.openingFuelQuantity.toString()).toBe('0');
    expect(createArg.closingFuelQuantity.toString()).toBe('0');
  });
});
