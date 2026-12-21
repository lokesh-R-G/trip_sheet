import { Router } from 'express';
import { auditController } from './audit.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { requireAuth, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';

const router = Router();
router.use(requireAuth(), requirePasswordChanged);

const auditIdParamSchema = z.object({
  id: zUuid,
});

router.get('/', requirePermission('audit_logs.read'), auditController.listAuditLogs);
router.get('/:id', requirePermission('audit_logs.read'), validate({ params: auditIdParamSchema }), auditController.getAuditLogById);

export const auditRouter = router;
