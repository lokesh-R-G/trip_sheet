import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validate } from '../../shared/validation/validate.middleware.js';
import { zUuid } from '../../shared/validation/custom-types.js';
import { getSecurityConfig } from '../sessions/session.types.js';
import { sessionService } from '../sessions/session.service.js';
import {
  activationCompleteSchema,
  activationRequestSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordCompleteSchema,
} from './auth.dto.js';
import { authController } from './auth.controller.js';
import { parseCookies, requireAuth, requireCsrf, requirePasswordChanged } from './auth.middleware.js';

async function optionalAuthForLogout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const config = getSecurityConfig();
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[config.sessionCookieName];

  if (!rawToken) {
    next();
    return;
  }

  // Require CSRF when a session cookie is being logged out
  requireCsrf(req, res, async (csrfErr?: unknown) => {
    if (csrfErr) {
      next(csrfErr);
      return;
    }
    try {
      req.auth = await sessionService.validateSessionToken(rawToken, {
        touchActivity: false,
      });
    } catch {
      // Session may already be expired/revoked; logout remains idempotent
    }
    next();
  });
}

const router = Router();

router.post(
  '/login',
  validate({ body: loginSchema }),
  authController.login
);

router.get(
  '/me',
  requireAuth({ touchActivity: false }),
  authController.me
);

router.post(
  '/change-password',
  requireAuth({ touchActivity: true }),
  requireCsrf,
  validate({ body: changePasswordSchema }),
  authController.changePassword
);

router.post(
  '/logout',
  optionalAuthForLogout,
  authController.logout
);

router.post(
  '/activation/request',
  validate({ body: activationRequestSchema }),
  authController.requestActivation
);

router.post(
  '/activation/complete',
  validate({ body: activationCompleteSchema }),
  authController.completeActivation
);

router.post(
  '/forgot-password',
  validate({ body: forgotPasswordSchema }),
  authController.forgotPassword
);

router.post(
  '/reset-password/complete',
  validate({ body: resetPasswordCompleteSchema }),
  authController.completePasswordReset
);

router.post(
  '/activity',
  requireAuth({ touchActivity: false }),
  requireCsrf,
  authController.touchActivity
);

router.get(
  '/sessions',
  requireAuth({ touchActivity: false }),
  authController.listMySessions
);

router.delete(
  '/sessions/:sessionId',
  requireAuth({ touchActivity: false }),
  requireCsrf,
  validate({ params: z.object({ sessionId: zUuid }) }),
  authController.revokeMySession
);

router.post(
  '/sessions/revoke-others',
  requireAuth({ touchActivity: false }),
  requireCsrf,
  authController.revokeOtherSessions
);

router.get(
  '/permissions',
  requireAuth({ touchActivity: false }),
  requirePasswordChanged,
  authController.myPermissions
);

export const authRouter = router;
