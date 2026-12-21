import { Router } from 'express';
import { driverController } from './driver.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import {
  createDriverSchema,
  updateDriverSchema,
  changeDriverStatusSchema,
  driverIdParamSchema,
  listDriversQuerySchema,
} from './dto/driver.dto.js';

const router = Router();
router.use(requireAuth(), requirePasswordChanged);

router.get(
  '/',
  requirePermission('drivers.read'),
  validate({ query: listDriversQuerySchema }),
  driverController.listDrivers
);

router.post(
  '/',
  requireCsrf,
  requirePermission('drivers.create'),
  validate({ body: createDriverSchema }),
  driverController.createDriver
);

router.get(
  '/:id',
  requirePermission('drivers.read'),
  validate({ params: driverIdParamSchema }),
  driverController.getDriverById
);

router.patch(
  '/:id',
  requireCsrf,
  requirePermission('drivers.update'),
  validate({ params: driverIdParamSchema, body: updateDriverSchema }),
  driverController.updateDriver
);

router.patch(
  '/:id/status',
  requireCsrf,
  requirePermission('drivers.status.change'),
  validate({ params: driverIdParamSchema, body: changeDriverStatusSchema }),
  driverController.changeDriverStatus
);

export const driverRouter = router;
