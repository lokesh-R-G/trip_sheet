import { Router } from 'express';
import { validate } from '../../shared/validation/validate.middleware.js';
import {
  requireAuth,
  requireBootstrapAdmin,
  requireCsrf,
  requirePasswordChanged,
} from '../auth/auth.middleware.js';
import {
  changeUserStatusSchema,
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from './user.dto.js';
import { userController } from './user.controller.js';

const router = Router();

// Protected by verified session, completed password change, CSRF (on mutations),
// and temporary Phase 2 bootstrap administrator authorization.
router.use(requireAuth(), requirePasswordChanged, requireBootstrapAdmin, requireCsrf);

router.get(
  '/',
  validate({ query: listUsersQuerySchema }),
  userController.listUsers
);

router.get(
  '/:id',
  validate({ params: userIdParamSchema }),
  userController.getUserById
);

router.post(
  '/',
  validate({ body: createUserSchema }),
  userController.createUser
);

router.patch(
  '/:id',
  validate({ params: userIdParamSchema, body: updateUserSchema }),
  userController.updateUser
);

router.patch(
  '/:id/status',
  validate({ params: userIdParamSchema, body: changeUserStatusSchema }),
  userController.changeUserStatus
);

router.post(
  '/:id/resend-activation',
  validate({ params: userIdParamSchema }),
  userController.resendActivation
);

export const userRouter = router;
