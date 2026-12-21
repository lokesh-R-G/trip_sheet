import { Request, Response, NextFunction } from 'express';
import { expenseService, ExpenseService } from './expense.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { prisma } from '../../shared/database/prisma.js';

export class ExpenseController {
  constructor(private service: ExpenseService = expenseService) {}

  submit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trip = await prisma.trip.findUnique({
        where: { id: req.body.tripId },
        select: { driverId: true, vehicleId: true },
      });
      if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'expenses.submit', trip)) {
        throw new ForbiddenError('You do not have scope permission to submit expenses for this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.submitExpense(req.body, actor);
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
      const existing = await prisma.tripExpense.findUnique({
        where: { id: req.params.id },
        include: { trip: { select: { driverId: true, vehicleId: true } } },
      });
      if (
        existing?.trip &&
        !authorizationService.canAccessTripRecord(req.authz!, 'expenses.review', existing.trip)
      ) {
        throw new ForbiddenError('You do not have scope permission to review expenses for this trip.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const result = await this.service.reviewExpense(req.params.id, req.body, actor);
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
      const result = await this.service.getExpenseById(req.params.id);
      if (result?.tripId) {
        const trip = await prisma.trip.findUnique({
          where: { id: result.tripId },
          select: { driverId: true, vehicleId: true },
        });
        if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'expenses.read', trip)) {
          throw new ForbiddenError('You do not have access to this expense.');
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

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { tripId, category, approvalStatus, page, limit } = req.query as any;
      if (tripId) {
        const trip = await prisma.trip.findUnique({
          where: { id: tripId },
          select: { driverId: true, vehicleId: true },
        });
        if (trip && !authorizationService.canAccessTripRecord(req.authz!, 'expenses.read', trip)) {
          throw new ForbiddenError('You do not have access to expenses for this trip.');
        }
      }
      const result = await this.service.listExpenses({
        tripId,
        category,
        approvalStatus,
        page: Number(page) || 1,
        limit: Number(limit) || 20,
      });

      let items = result.items;
      const scopes = authorizationService.getScopes(req.authz!, 'expenses.read');
      if (!scopes.includes('ALL') && items.length > 0) {
        const tripIds = Array.from(new Set(items.map((i: any) => i.tripId).filter(Boolean)));
        const trips = await prisma.trip.findMany({
          where: { id: { in: tripIds } },
          select: { id: true, driverId: true, vehicleId: true },
        });
        const tripMap = new Map(trips.map((t) => [t.id, t]));
        items = items.filter((i: any) => {
          const t = tripMap.get(i.tripId);
          return t ? authorizationService.canAccessTripRecord(req.authz!, 'expenses.read', t) : false;
        });
      }

      res.status(200).json({
        success: true,
        data: items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const expenseController = new ExpenseController();
