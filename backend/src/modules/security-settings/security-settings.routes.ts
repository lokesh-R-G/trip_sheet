import { Router } from 'express';
import { validate } from '../../shared/validation/validate.middleware.js';
import {
  requireAuth,
  requireCsrf,
  requirePasswordChanged,
} from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import { updateSecuritySettingsSchema } from './security-settings.dto.js';
import { securitySettingsController } from './security-settings.controller.js';

const router = Router();

router.use(requireAuth(), requirePasswordChanged, requireCsrf);

router.get('/', requirePermission('iam.security_settings.read'), securitySettingsController.getSettings);
router.patch(
  '/',
  requirePermission('iam.security_settings.update'),
  validate({ body: updateSecuritySettingsSchema }),
  securitySettingsController.updateSettings
);
router.get('/email-readiness', requirePermission('iam.security_settings.read'), securitySettingsController.getEmailReadiness);
router.post('/verify-smtp', requirePermission('iam.security_settings.update'), securitySettingsController.verifySmtp);

export const securitySettingsRouter = router;
