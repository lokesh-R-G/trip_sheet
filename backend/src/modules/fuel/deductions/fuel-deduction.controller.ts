import { Request, Response, NextFunction } from 'express';
import { fuelDeductionService, FuelDeductionService } from './fuel-deduction.service.js';
import { authorizationService } from '../../authorization/authorization.service.js';
import { ForbiddenError } from '../../../shared/errors/index.js';
import { prisma } from '../../../shared/database/prisma.js';

export class FuelDeductionController {
  constructor(private service: FuelDeductionService = fuelDeductionService) {}

  propose = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trip = await prisma.trip.findUnique({
        where: { id: req.body.tripId },
        select: { driverId: true, vehicleId: true },
      });
      if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'fuel_deductions.propose', trip)) {
        throw new ForbiddenError('You do not have scope permission to propose fuel deductions for this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.proposeDeduction(req.body, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  review = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.tripFuelDeduction.findUnique({
        where: { id: req.params.id },
        include: { trip: { select: { driverId: true, vehicleId: true } } },
      });
      if (
        existing?.trip &&
        !authorizationService.canAccessTripRecord(req.authz!, 'fuel_deductions.review', existing.trip)
      ) {
        throw new ForbiddenError('You do not have scope permission to review this fuel deduction.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.reviewProposal(req.params.id, req.body, actor);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getById(req.params.id);
      if (result?.tripId) {
        const trip = await prisma.trip.findUnique({
          where: { id: result.tripId },
          select: { driverId: true, vehicleId: true },
        });
        if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'fuel_deductions.read', trip)) {
          throw new ForbiddenError('You do not have access to this fuel deduction.');
        }
      }
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getByTripId = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trip = await prisma.trip.findUnique({
        where: { id: req.params.tripId },
        select: { driverId: true, vehicleId: true },
      });
      if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'fuel_deductions.read', trip)) {
        throw new ForbiddenError('You do not have access to fuel deductions for this trip.');
      }
      const result = await this.service.getByTripId(req.params.tripId);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { reviewStatus, payrollMonth } = req.query as any;
      const result = await this.service.list({ reviewStatus, payrollMonth });
      let scoped = result;
      const scopes = authorizationService.getScopes(req.authz!, 'fuel_deductions.read');
      if (!scopes.includes('ALL') && Array.isArray(result) && result.length > 0) {
        const tripIds = Array.from(new Set(result.map((r: any) => r.tripId).filter(Boolean)));
        const trips = await prisma.trip.findMany({
          where: { id: { in: tripIds } },
          select: { id: true, driverId: true, vehicleId: true },
        });
        const tripMap = new Map(trips.map((t) => [t.id, t]));
        scoped = result.filter((r: any) => {
          const t = tripMap.get(r.tripId);
          return t ? authorizationService.canAccessTripRecord(req.authz!, 'fuel_deductions.read', t) : false;
        });
      }
      res.status(200).json({
        success: true,
        data: scoped,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const fuelDeductionController = new FuelDeductionController();
