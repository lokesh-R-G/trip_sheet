import { Router } from 'express';
import { validate } from '../../shared/validation/validate.middleware.js';
import {
  requireAuth,
  requireBootstrapAdmin,
  requireCsrf,
  requirePasswordChanged,
} from '../auth/auth.middleware.js';
import { updateSecuritySettingsSchema } from './security-settings.dto.js';
import { securitySettingsController } from './security-settings.controller.js';

const router = Router();

router.use(requireAuth(), requirePasswordChanged, requireBootstrapAdmin, requireCsrf);

router.get('/', securitySettingsController.getSettings);
router.patch(
  '/',
  validate({ body: updateSecuritySettingsSchema }),
  securitySettingsController.updateSettings
);
router.get('/email-readiness', securitySettingsController.getEmailReadiness);
router.post('/verify-smtp', securitySettingsController.verifySmtp);

export const securitySettingsRouter = router;
