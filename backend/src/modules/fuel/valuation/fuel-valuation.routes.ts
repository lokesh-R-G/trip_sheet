import { Router } from 'express';
import { fuelValuationController } from './fuel-valuation.controller.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requirePermission } from '../../authorization/authorization.middleware.js';

export const fuelValuationRouter = Router();
fuelValuationRouter.use(requireAuth(), requirePasswordChanged);

fuelValuationRouter.post('/', requireCsrf, requirePermission('fuel_policies.manage'), fuelValuationController.create);
fuelValuationRouter.get('/', requirePermission('fuel_policies.read'), fuelValuationController.list);
