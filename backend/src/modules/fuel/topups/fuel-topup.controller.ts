import { Request, Response, NextFunction } from 'express';
import { fuelTopUpService, FuelTopUpService } from './fuel-topup.service.js';
import { authorizationService } from '../../authorization/authorization.service.js';
import { ForbiddenError } from '../../../shared/errors/index.js';

export class FuelTopUpController {
  constructor(private service: FuelTopUpService = fuelTopUpService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (
        req.body.vehicleId &&
        !authorizationService.canAccessVehicleRecord(req.authz!, 'fuel_topups.create', req.body.vehicleId)
      ) {
        throw new ForbiddenError('You do not have scope permission to record fuel top-ups for this vehicle.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.createTopUp(req.body, actor);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getTopUpById(req.params.id);
      if (
        result?.vehicleId &&
        !authorizationService.canAccessVehicleRecord(req.authz!, 'fuel_topups.read', result.vehicleId)
      ) {
        throw new ForbiddenError('You do not have access to this fuel top-up record.');
      }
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
      const { vehicleId, startDate, endDate, page, limit } = req.query as any;
      if (
        vehicleId &&
        !authorizationService.canAccessVehicleRecord(req.authz!, 'fuel_topups.read', vehicleId)
      ) {
        throw new ForbiddenError('You do not have access to fuel top-ups for this vehicle.');
      }
      const result = await this.service.listTopUps({
        vehicleId,
        startDate,
        endDate,
        page: Number(page) || 1,
        limit: Number(limit) || 20,
      });
      const scopedItems = result.items.filter((item: any) =>
        item?.vehicleId
          ? authorizationService.canAccessVehicleRecord(req.authz!, 'fuel_topups.read', item.vehicleId)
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
}

export const fuelTopUpController = new FuelTopUpController();
