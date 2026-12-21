import { Request, Response, NextFunction } from 'express';
import { tripLifecycleService, TripLifecycleService } from './lifecycle/trip-lifecycle.service.js';
import { TripStatus } from './lifecycle/trip-lifecycle.engine.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { prisma } from '../../shared/database/prisma.js';

export class TripController {
  constructor(private readonly service: TripLifecycleService = tripLifecycleService) {}

  public createTrip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.create', {
          driverId: req.body.driverId,
          vehicleId: req.body.vehicleId,
        })
      ) {
        throw new ForbiddenError('You do not have scope permission to create a trip for this driver/vehicle.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const trip = await this.service.createTrip(req.body, actor, ip);
      res.status(201).json({
        success: true,
        data: trip,
      });
    } catch (err) {
      next(err);
    }
  };

  public getTripById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trip = await this.service.getTripById(req.params.id);
      if (
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.read', {
          driverId: trip.driverId,
          vehicleId: trip.vehicleId,
        })
      ) {
        throw new ForbiddenError('You do not have access to this trip.');
      }
      res.status(200).json({
        success: true,
        data: trip,
      });
    } catch (err) {
      next(err);
    }
  };

  public listTrips = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as any;
      const scopeWhere = authorizationService.buildTripWhere(req.authz!, 'trips.read');
      const result = await this.service.listTrips({
        status: query.status,
        driverId: query.driverId,
        vehicleId: query.vehicleId,
        search: query.search,
        page: query.page,
        limit: query.limit,
        scopeWhere,
      });

      res.status(200).json({
        success: true,
        data: result.trips,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public updateTrip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.trip.findUnique({
        where: { id: req.params.id },
        select: { driverId: true, vehicleId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.update', existing)
      ) {
        throw new ForbiddenError('You do not have permission to update this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const trip = await this.service.updateTrip(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: trip,
      });
    } catch (err) {
      next(err);
    }
  };

  public transitionTrip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.trip.findUnique({
        where: { id: req.params.id },
        select: { driverId: true, vehicleId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.transition', existing)
      ) {
        throw new ForbiddenError('You do not have permission to transition this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const trip = await this.service.transitionTrip(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: trip,
      });
    } catch (err) {
      next(err);
    }
  };

  public exceptionalCorrection = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.trip.findUnique({
        where: { id: req.params.id },
        select: { driverId: true, vehicleId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.exceptional_correction', existing)
      ) {
        throw new ForbiddenError('You do not have permission to apply exceptional corrections to this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const trip = await this.service.applyExceptionalCorrection(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: trip,
      });
    } catch (err) {
      next(err);
    }
  };

  public validateTransition = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.trip.findUnique({
        where: { id: req.params.id },
        select: { driverId: true, vehicleId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessTripRecord(req.authz!, 'trips.read', existing)
      ) {
        throw new ForbiddenError('You do not have access to this trip.');
      }
      const targetStatus = req.query.targetStatus as TripStatus;
      const validation = await this.service.dryRunValidation(req.params.id, targetStatus);
      res.status(200).json({
        success: true,
        data: validation,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const tripController = new TripController();
