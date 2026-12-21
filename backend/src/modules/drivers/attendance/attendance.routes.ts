import { Router } from 'express';
import { attendanceController } from './attendance.controller.js';
import { validate } from '../../../shared/validation/validate.middleware.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requireAnyPermission, requirePermission } from '../../authorization/authorization.middleware.js';
import {
  markAttendanceSchema,
  bulkMarkAttendanceSchema,
  updateAttendanceSchema,
  attendanceIdParamSchema,
  listAttendanceQuerySchema,
  monthlySummaryQuerySchema,
} from './dto/attendance.dto.js';

const router = Router();
router.use(requireAuth(), requirePasswordChanged);

router.get(
  '/',
  requirePermission('attendance.read'),
  validate({ query: listAttendanceQuerySchema }),
  attendanceController.listAttendance
);

router.post(
  '/',
  requireCsrf,
  requirePermission('attendance.mark'),
  validate({ body: markAttendanceSchema }),
  attendanceController.markAttendance
);

router.post(
  '/bulk',
  requireCsrf,
  requirePermission('attendance.mark'),
  validate({ body: bulkMarkAttendanceSchema }),
  attendanceController.bulkMarkAttendance
);

router.get(
  '/summary/monthly',
  requirePermission('attendance.read'),
  validate({ query: monthlySummaryQuerySchema }),
  attendanceController.getMonthlySummary
);

router.get(
  '/:id',
  requirePermission('attendance.read'),
  validate({ params: attendanceIdParamSchema }),
  attendanceController.getAttendanceById
);

router.patch(
  '/:id',
  requireCsrf,
  requireAnyPermission(['attendance.update', 'attendance.approve']),
  validate({ params: attendanceIdParamSchema, body: updateAttendanceSchema }),
  attendanceController.updateAttendance
);

router.get(
  '/:id/audit',
  requirePermission('attendance.read'),
  validate({ params: attendanceIdParamSchema }),
  attendanceController.getAuditHistory
);

export const attendanceRouter = router;

