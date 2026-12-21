import { Request, Response, NextFunction } from 'express';
import { driverService, DriverService } from './driver.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';

export class DriverController {
  constructor(private readonly service: DriverService = driverService) {}

  public createDriver = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const driver = await this.service.createDriver(req.body, actor, ip);
      res.status(201).json({
        success: true,
        data: driver,
      });
    } catch (err) {
      next(err);
    }
  };

  public getDriverById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'drivers.read', req.params.id)) {
        throw new ForbiddenError('You do not have access to this driver record.');
      }
      const driver = await this.service.getDriverById(req.params.id);
      res.status(200).json({
        success: true,
        data: driver,
      });
    } catch (err) {
      next(err);
    }
  };

  public listDrivers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as any;
      const scopeWhere = authorizationService.buildDriverWhere(req.authz!, 'drivers.read', 'id');
      const result = await this.service.listDrivers({
        status: query.status,
        search: query.search,
        page: query.page,
        limit: query.limit,
        scopeWhere,
      });

      res.status(200).json({
        success: true,
        data: result.drivers,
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

  public updateDriver = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'drivers.update', req.params.id)) {
        throw new ForbiddenError('You do not have permission to update this driver record.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const driver = await this.service.updateDriver(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: driver,
      });
    } catch (err) {
      next(err);
    }
  };

  public changeDriverStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'drivers.status.change', req.params.id)) {
        throw new ForbiddenError('You do not have permission to change status for this driver.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const driver = await this.service.changeDriverStatus(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: driver,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const driverController = new DriverController();
