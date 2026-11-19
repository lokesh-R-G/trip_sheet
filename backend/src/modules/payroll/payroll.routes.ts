import { Router, Request, Response, NextFunction } from 'express';
import { payrollService } from './payroll.service.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { validate } from '../../shared/validation/validate.middleware.js';

export const payrollRouter = Router();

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

payrollRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const list = await payrollService.listRuns();
    res.status(200).json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/month/:month', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const run = await payrollService.getRunByMonth(req.params.month);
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
  validate({ body: generateSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = (req as any).user?.name || req.headers['x-actor-id'] || 'payroll-officer';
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
  validate({ params: approveRecordParamsSchema, body: approveRecordBodySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = (req as any).user?.name || req.headers['x-actor-id'] || 'payroll-officer';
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
  validate({ params: finalizeParamsSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = (req as any).user?.name || req.headers['x-actor-id'] || 'payroll-officer';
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
