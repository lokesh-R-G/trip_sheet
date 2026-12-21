import { Router } from 'express';
import { settlementController } from './settlement.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { FinalizeSettlementSchema, ReopenSettlementSchema, RecordTripCashReturnSchema } from './settlement.dto.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';

export const settlementRouter = Router();
settlementRouter.use(requireAuth(), requirePasswordChanged);

const tripIdParamSchema = z.object({ tripId: zUuid });

settlementRouter.get(
  '/trip/:tripId',
  requirePermission('settlements.read'),
  validate({ params: tripIdParamSchema }),
  settlementController.getCalculation
);

settlementRouter.post(
  '/trip/:tripId/finalize',
  requireCsrf,
  requirePermission('settlements.finalize'),
  validate({ params: tripIdParamSchema, body: FinalizeSettlementSchema }),
  settlementController.finalize
);

settlementRouter.post(
  '/trip/:tripId/reopen',
  requireCsrf,
  requirePermission('settlements.reopen'),
  validate({ params: tripIdParamSchema, body: ReopenSettlementSchema }),
  settlementController.reopen
);

settlementRouter.post(
  '/trip/:tripId/return',
  requireCsrf,
  requirePermission('settlements.return'),
  validate({ params: tripIdParamSchema, body: RecordTripCashReturnSchema }),
  settlementController.recordCashReturn
);
