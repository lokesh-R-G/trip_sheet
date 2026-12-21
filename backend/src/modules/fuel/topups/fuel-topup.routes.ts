import { Router } from 'express';
import { fuelTopUpController } from './fuel-topup.controller.js';
import { validate } from '../../../shared/validation/validate.middleware.js';
import { CreateFuelTopUpSchema, QueryFuelTopUpSchema } from './fuel-topup.dto.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requirePermission } from '../../authorization/authorization.middleware.js';

export const fuelTopUpRouter = Router();
fuelTopUpRouter.use(requireAuth(), requirePasswordChanged);

fuelTopUpRouter.post(
  '/',
  requireCsrf,
  requirePermission('fuel_topups.create'),
  validate({ body: CreateFuelTopUpSchema }),
  fuelTopUpController.create
);

fuelTopUpRouter.get(
  '/',
  requirePermission('fuel_topups.read'),
  validate({ query: QueryFuelTopUpSchema }),
  fuelTopUpController.list
);

fuelTopUpRouter.get(
  '/:id',
  requirePermission('fuel_topups.read'),
  fuelTopUpController.getById
);
