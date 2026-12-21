import { Request, Response, NextFunction } from 'express';
import { tripFuelRecordService, TripFuelRecordService } from './trip-fuel-record.service.js';
import { authorizationService } from '../../authorization/authorization.service.js';
import { ForbiddenError } from '../../../shared/errors/index.js';
import { prisma } from '../../../shared/database/prisma.js';

async function assertTripFuelScope(req: Request, permissionCode: string): Promise<void> {
  const trip = await prisma.trip.findUnique({
    where: { id: req.params.tripId },
    select: { driverId: true, vehicleId: true },
  });
  if (trip && !authorizationService.canAccessTripRecord(req.authz!, permissionCode, trip)) {
    throw new ForbiddenError('You do not have scope access to fuel records for this trip.');
  }
}

export class TripFuelRecordController {
  constructor(private service: TripFuelRecordService = tripFuelRecordService) {}

  save = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripFuelScope(req, 'trip_fuel.manage');
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.saveFuelRecord(req.params.tripId, req.body, actor);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  addAddition = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripFuelScope(req, 'trip_fuel.manage');
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.addAddition(req.params.tripId, req.body, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getByTripId = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await assertTripFuelScope(req, 'trip_fuel.read');
      const result = await this.service.getFuelRecord(req.params.tripId);
      if (!result) {
        res.status(404).json({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: `Fuel record for trip "${req.params.tripId}" not found.`,
          },
        });
        return;
      }
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const tripFuelRecordController = new TripFuelRecordController();
