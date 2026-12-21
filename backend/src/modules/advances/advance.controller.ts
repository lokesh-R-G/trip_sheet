import { Request, Response, NextFunction } from 'express';
import { advanceService, AdvanceService } from './advance.service.js';
import { driverLedgerService } from './ledger/driver-ledger.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { prisma } from '../../shared/database/prisma.js';

export class AdvanceController {
  constructor(private service: AdvanceService = advanceService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'advances.create', req.body.driverId)) {
        throw new ForbiddenError('You do not have scope permission to issue an advance for this driver.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.createTransaction(req.body, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { driverId, tripId, transactionType, startDate, endDate, page, limit } = req.query as any;
      if (driverId && !authorizationService.canAccessDriverRecord(req.authz!, 'advances.read', driverId)) {
        throw new ForbiddenError('You do not have access to advances for this driver.');
      }
      const result = await this.service.listTransactions({
        driverId,
        tripId,
        transactionType,
        startDate,
        endDate,
        page: Number(page) || 1,
        limit: Number(limit) || 20,
      });
      const scopedItems = result.items.filter((item: any) =>
        item?.driverId
          ? authorizationService.canAccessDriverRecord(req.authz!, 'advances.read', item.driverId)
          : false
      );
      res.status(200).json({
        success: true,
        data: scopedItems,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getTransactionById(req.params.id);
      if (result?.driverId && !authorizationService.canAccessDriverRecord(req.authz!, 'advances.read', result.driverId)) {
        throw new ForbiddenError('You do not have access to this advance transaction.');
      }
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getDriverSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'advances.read', req.params.driverId)) {
        throw new ForbiddenError('You do not have access to this driver advance summary.');
      }
      const result = await this.service.getDriverSummary(req.params.driverId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getDriverLedger = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'advances.read', req.params.driverId)) {
        throw new ForbiddenError('You do not have access to this driver advance ledger.');
      }
      const { startDate, endDate, tripId, transactionType, page, limit } = req.query as any;
      const result = await driverLedgerService.getDriverLedger(req.params.driverId, {
        startDate,
        endDate,
        tripId,
        transactionType,
        page: Number(page) || 1,
        limit: Number(limit) || 50,
      });
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  allocateToTrip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trip = await prisma.trip.findUnique({
        where: { id: req.params.tripId },
        select: { driverId: true, vehicleId: true },
      });
      if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'advances.allocate', trip)) {
        throw new ForbiddenError('You do not have scope permission to allocate advances to this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const { amount } = req.body;
      const result = await this.service.allocateAdvancesToTrip(req.params.tripId, amount, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  releaseAllocation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const alloc = await prisma.advanceSettlementAllocation.findUnique({
        where: { id: req.params.id },
        include: { trip: { select: { driverId: true, vehicleId: true } } },
      });
      if (
        alloc?.trip &&
        !authorizationService.canAccessTripRecord(req.authz!, 'advances.release', alloc.trip)
      ) {
        throw new ForbiddenError('You do not have scope permission to release this advance allocation.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const { reason } = req.body;
      const result = await this.service.releaseAllocation(req.params.id, reason, actor);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const advanceController = new AdvanceController();
