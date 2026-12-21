import { Request, Response, NextFunction } from 'express';
import { settlementService, SettlementService } from './settlement.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { prisma } from '../../shared/database/prisma.js';

async function assertTripScope(req: Request, permissionCode: string): Promise<void> {
  const trip = await prisma.trip.findUnique({
    where: { id: req.params.tripId },
    select: { driverId: true, vehicleId: true },
  });
  if (trip && !authorizationService.canAccessTripRecord(req.authz!, permissionCode, trip)) {
    throw new ForbiddenError('You do not have scope access to this trip settlement.');
  }
}

export class SettlementController {
  constructor(private service: SettlementService = settlementService) {}

  getCalculation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripScope(req, 'settlements.read');
      const result = await this.service.calculateLiveSettlement(req.params.tripId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  finalize = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripScope(req, 'settlements.finalize');
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.finalizeSettlement(req.params.tripId, req.body, actor);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  reopen = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripScope(req, 'settlements.reopen');
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.reopenSettlement(req.params.tripId, req.body, actor);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  recordCashReturn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripScope(req, 'settlements.return');
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.recordCashReturn(req.params.tripId, req.body, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const settlementController = new SettlementController();
