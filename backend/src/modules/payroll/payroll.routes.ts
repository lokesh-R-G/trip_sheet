import { Router, Request, Response, NextFunction } from 'express';
import { payrollService } from './payroll.service.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ForbiddenError } from '../../shared/errors/index.js';
import { prisma } from '../../shared/database/prisma.js';

export const payrollRouter = Router();
payrollRouter.use(requireAuth(), requirePasswordChanged);

const generateSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, { message: 'Month must be in YYYY-MM format' }),
  calculationMethod: z.enum(['Fixed 30 Days', 'Calendar Days', 'Working Days']).optional(),
  roundOffMethod: z.enum(['Nearest Rupee', 'Nearest 10', 'None']).optional(),
  pfCeilingAmount: z.number().optional(),
});

const finalizeParamsSchema = z.object({
  id: zUuid,
});

const approveRecordParamsSchema = z.object({
  id: zUuid,
});

const approveRecordBodySchema = z.object({
  notes: z.string().optional(),
});

payrollRouter.get('/', requirePermission('payroll.read'), async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const list = await payrollService.listRuns();
    res.status(200).json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/month/:month', requirePermission('payroll.read'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const run = await payrollService.getRunByMonth(req.params.month);
    if (run && Array.isArray((run as any).records)) {
      const scopedRecords = (run as any).records.filter((rec: any) =>
        rec?.driverId
          ? authorizationService.canAccessDriverRecord(req.authz!, 'payroll.read', rec.driverId)
          : false
      );
      res.status(200).json({ success: true, data: { ...run, records: scopedRecords } });
      return;
    }
    res.status(200).json({ success: true, data: run });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/payroll/generate
 * Generates monthly driver payroll using manual attendance, ESS salary engine & statutory proration.
 */
payrollRouter.post(
  '/generate',
  requireCsrf,
  requirePermission('payroll.generate'),
  validate({ body: generateSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ipAddress = req.ip;
      const run = await payrollService.generateRunForMonth(
        req.body,
        actor as string,
        ipAddress
      );
      res.status(201).json({ success: true, data: run });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/payroll/records/:id/approve
 * Approves an individual driver payroll record.
 */
payrollRouter.post(
  '/records/:id/approve',
  requireCsrf,
  requirePermission('payroll.record.approve'),
  validate({ params: approveRecordParamsSchema, body: approveRecordBodySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await prisma.payrollRecord.findUnique({
        where: { id: req.params.id },
        select: { driverId: true },
      });
      if (
        existing &&
        !authorizationService.canAccessDriverRecord(req.authz!, 'payroll.record.approve', existing.driverId)
      ) {
        throw new ForbiddenError('You do not have scope permission to approve payroll for this driver.');
      }
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ipAddress = req.ip;
      const approved = await payrollService.approveRecord(
        req.params.id,
        actor as string,
        req.body.notes,
        ipAddress
      );
      res.status(200).json({ success: true, data: approved });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/payroll/:id/finalize
 * Finalizes and seals the monthly payroll run.
 */
payrollRouter.post(
  '/:id/finalize',
  requireCsrf,
  requirePermission('payroll.finalize'),
  validate({ params: finalizeParamsSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;
      const ipAddress = req.ip;
      const finalized = await payrollService.finalizeRun(
        req.params.id,
        actor as string,
        ipAddress
      );
      res.status(200).json({ success: true, data: finalized });
    } catch (err) {
      next(err);
    }
  }
);
