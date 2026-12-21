import { Request, Response, NextFunction } from 'express';
import { attendanceService, AttendanceService } from './attendance.service.js';
import { authorizationService } from '../../authorization/authorization.service.js';
import { ForbiddenError } from '../../../shared/errors/index.js';
import { prisma } from '../../../shared/database/prisma.js';

export class AttendanceController {
  constructor(private readonly service: AttendanceService = attendanceService) {}

  public markAttendance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'attendance.mark', req.body.driverId)) {
        throw new ForbiddenError('You do not have scope permission to mark attendance for this driver.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const attendance = await this.service.markAttendance(req.body, actor, ip);
      res.status(201).json({
        success: true,
        data: attendance,
      });
    } catch (err) {
      next(err);
    }
  };

  public bulkMarkAttendance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const records: Array<{ driverId: string }> = req.body.records || [];
      for (const rec of records) {
        if (!authorizationService.canAccessDriverRecord(req.authz!, 'attendance.mark', rec.driverId)) {
          throw new ForbiddenError('You do not have scope permission to mark attendance for one or more selected drivers.');
        }
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const result = await this.service.bulkMarkAttendance(req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  public getAttendanceById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const attendance = await this.service.getAttendanceById(req.params.id);
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'attendance.read', attendance.driverId)) {
        throw new ForbiddenError('You do not have access to this attendance record.');
      }
      res.status(200).json({
        success: true,
        data: attendance,
      });
    } catch (err) {
      next(err);
    }
  };

  public listAttendance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as any;
      if (
        query.driverId &&
        !authorizationService.canAccessDriverRecord(req.authz!, 'attendance.read', query.driverId)
      ) {
        throw new ForbiddenError('You do not have access to attendance for this driver.');
      }
      const result = await this.service.listAttendance({
        driverId: query.driverId,
        date: query.date,
        startDate: query.startDate,
        endDate: query.endDate,
        status: query.status,
        source: query.source,
        page: query.page,
        limit: query.limit,
      });

      const scopedAttendances = result.attendances.filter((a) =>
        authorizationService.canAccessDriverRecord(req.authz!, 'attendance.read', a.driverId)
      );

      res.status(200).json({
        success: true,
        data: scopedAttendances,
        meta: {
          total: scopedAttendances.length === result.attendances.length ? result.total : scopedAttendances.length,
          page: result.page,
          limit: result.limit,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public updateAttendance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const existing = await prisma.driverAttendance.findUnique({
        where: { id: req.params.id },
        select: { driverId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessDriverRecord(req.authz!, 'attendance.update', existing.driverId) &&
        !authorizationService.canAccessDriverRecord(req.authz!, 'attendance.approve', existing.driverId)
      ) {
        throw new ForbiddenError('You do not have permission to update this attendance record.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ip = req.ip || req.socket.remoteAddress;
      const attendance = await this.service.updateAttendance(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: attendance,
      });
    } catch (err) {
      next(err);
    }
  };

  public getMonthlySummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as any;
      if (
        query.driverId &&
        !authorizationService.canAccessDriverRecord(req.authz!, 'attendance.read', query.driverId)
      ) {
        throw new ForbiddenError('You do not have access to monthly summary for this driver.');
      }
      const summary = await this.service.getMonthlySummary(query.month, query.driverId);
      const scopedSummary = Array.isArray(summary)
        ? summary.filter((row: any) =>
            row?.driverId
              ? authorizationService.canAccessDriverRecord(req.authz!, 'attendance.read', row.driverId)
              : true
          )
        : summary;
      res.status(200).json({
        success: true,
        data: scopedSummary,
      });
    } catch (err) {
      next(err);
    }
  };

  public getAuditHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const history = await this.service.getAuditHistory(req.params.id);
      res.status(200).json({
        success: true,
        data: history,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const attendanceController = new AttendanceController();

