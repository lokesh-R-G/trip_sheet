import { Router } from 'express';
import { fuelDeductionController } from './fuel-deduction.controller.js';
import { validate } from '../../../shared/validation/validate.middleware.js';
import { ProposeFuelDeductionSchema, ReviewDeductionActionSchema } from './fuel-deduction.dto.js';
import { z } from 'zod';
import { zUuid } from '../../../shared/validation/custom-types.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requirePermission } from '../../authorization/authorization.middleware.js';

export const fuelDeductionRouter = Router();
fuelDeductionRouter.use(requireAuth(), requirePasswordChanged);

const idParamSchema = z.object({
  id: zUuid,
});

const tripIdParamSchema = z.object({
  tripId: zUuid,
});

fuelDeductionRouter.post(
  '/propose',
  requireCsrf,
  requirePermission('fuel_deductions.propose'),
  validate({ body: ProposeFuelDeductionSchema }),
  fuelDeductionController.propose
);

fuelDeductionRouter.post(
  '/:id/review',
  requireCsrf,
  requirePermission('fuel_deductions.review'),
  validate({ params: idParamSchema, body: ReviewDeductionActionSchema }),
  fuelDeductionController.review
);

fuelDeductionRouter.get(
  '/',
  requirePermission('fuel_deductions.read'),
  fuelDeductionController.list
);

fuelDeductionRouter.get(
  '/trip/:tripId',
  requirePermission('fuel_deductions.read'),
  validate({ params: tripIdParamSchema }),
  fuelDeductionController.getByTripId
);

fuelDeductionRouter.get(
  '/:id',
  requirePermission('fuel_deductions.read'),
  validate({ params: idParamSchema }),
  fuelDeductionController.getById
);
