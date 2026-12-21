import { Router } from 'express';
import { advanceController } from './advance.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { CreateAdvanceTransactionSchema, QueryAdvanceSchema, DriverLedgerQuerySchema } from './advance.dto.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';

export const advanceRouter = Router();
advanceRouter.use(requireAuth(), requirePasswordChanged);

const idParamSchema = z.object({ id: zUuid });
const driverIdParamSchema = z.object({ driverId: zUuid });
const tripIdParamSchema = z.object({ tripId: zUuid });

const AllocateAdvanceSchema = z.object({
  amount: z.union([z.number(), z.string()]).refine((val) => {
    const num = Number(val);
    return !isNaN(num) && num > 0;
  }, 'amount must be a positive number'),
});

const ReleaseAllocationSchema = z.object({
  reason: z.string().min(2, 'reason is required to release an advance allocation'),
});

advanceRouter.post(
  '/',
  requireCsrf,
  requirePermission('advances.create'),
  validate({ body: CreateAdvanceTransactionSchema }),
  advanceController.create
);

advanceRouter.get(
  '/',
  requirePermission('advances.read'),
  validate({ query: QueryAdvanceSchema }),
  advanceController.list
);

advanceRouter.get(
  '/driver/:driverId/summary',
  requirePermission('advances.read'),
  validate({ params: driverIdParamSchema }),
  advanceController.getDriverSummary
);

advanceRouter.get(
  '/driver/:driverId/ledger',
  requirePermission('advances.read'),
  validate({ params: driverIdParamSchema, query: DriverLedgerQuerySchema }),
  advanceController.getDriverLedger
);

advanceRouter.post(
  '/trips/:tripId/allocate',
  requireCsrf,
  requirePermission('advances.allocate'),
  validate({ params: tripIdParamSchema, body: AllocateAdvanceSchema }),
  advanceController.allocateToTrip
);

advanceRouter.post(
  '/allocations/:id/release',
  requireCsrf,
  requirePermission('advances.release'),
  validate({ params: idParamSchema, body: ReleaseAllocationSchema }),
  advanceController.releaseAllocation
);

advanceRouter.get(
  '/:id',
  requirePermission('advances.read'),
  validate({ params: idParamSchema }),
  advanceController.getById
);
