import { Router } from 'express';
import { tripController } from './trip.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import {
  createTripSchema,
  updateTripSchema,
  tripTransitionSchema,
  exceptionalCorrectionSchema,
  listTripsQuerySchema,
} from './dto/trip.dto.js';
import { routeSegmentRouter } from './routes/route-segment.routes.js';
import { tripFuelRecordController } from '../fuel/consumption/trip-fuel-record.controller.js';
import { SaveTripFuelRecordSchema, AddTripFuelAdditionSchema } from '../fuel/consumption/trip-fuel-record.dto.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';

const router = Router();
router.use(requireAuth(), requirePasswordChanged);

const tripIdParamSchema = z.object({
  id: zUuid,
});

router.get(
  '/',
  requirePermission('trips.read'),
  validate({ query: listTripsQuerySchema }),
  tripController.listTrips
);

router.post(
  '/',
  requireCsrf,
  requirePermission('trips.create'),
  validate({ body: createTripSchema }),
  tripController.createTrip
);

router.get(
  '/:id',
  requirePermission('trips.read'),
  validate({ params: tripIdParamSchema }),
  tripController.getTripById
);

router.patch(
  '/:id',
  requireCsrf,
  requirePermission('trips.update'),
  validate({ params: tripIdParamSchema, body: updateTripSchema }),
  tripController.updateTrip
);

router.post(
  '/:id/transition',
  requireCsrf,
  requirePermission('trips.transition'),
  validate({ params: tripIdParamSchema, body: tripTransitionSchema }),
  tripController.transitionTrip
);

router.post(
  '/:id/exceptional-correction',
  requireCsrf,
  requirePermission('trips.exceptional_correction'),
  validate({ params: tripIdParamSchema, body: exceptionalCorrectionSchema }),
  tripController.exceptionalCorrection
);

router.get(
  '/:id/validate',
  requirePermission('trips.read'),
  validate({ params: tripIdParamSchema }),
  tripController.validateTransition
);

// Mount nested route segment routes
router.use('/:tripId/segments', requirePermission('trips.segments.manage'), routeSegmentRouter);

// Mount nested trip fuel routes
router.get('/:tripId/fuel', requirePermission('trip_fuel.read'), tripFuelRecordController.getByTripId);
router.post(
  '/:tripId/fuel',
  requireCsrf,
  requirePermission('trip_fuel.manage'),
  validate({ body: SaveTripFuelRecordSchema }),
  tripFuelRecordController.save
);
router.put(
  '/:tripId/fuel',
  requireCsrf,
  requirePermission('trip_fuel.manage'),
  validate({ body: SaveTripFuelRecordSchema }),
  tripFuelRecordController.save
);
router.post(
  '/:tripId/fuel/additions',
  requireCsrf,
  requirePermission('trip_fuel.manage'),
  validate({ body: AddTripFuelAdditionSchema }),
  tripFuelRecordController.addAddition
);

export const tripRouter = router;
