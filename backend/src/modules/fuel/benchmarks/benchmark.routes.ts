import { Router } from 'express';
import { benchmarkController } from './benchmark.controller.js';
import { validate } from '../../../shared/validation/validate.middleware.js';
import { CreateMileageBenchmarkSchema } from './benchmark.dto.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requirePermission } from '../../authorization/authorization.middleware.js';

export const benchmarkRouter = Router();
benchmarkRouter.use(requireAuth(), requirePasswordChanged);

benchmarkRouter.post(
  '/',
  requireCsrf,
  requirePermission('benchmarks.manage'),
  validate({ body: CreateMileageBenchmarkSchema }),
  benchmarkController.create
);

benchmarkRouter.get(
  '/',
  requirePermission('benchmarks.read'),
  benchmarkController.list
);

benchmarkRouter.get(
  '/resolve/:tripId',
  requirePermission('benchmarks.read'),
  benchmarkController.resolveForTrip
);
