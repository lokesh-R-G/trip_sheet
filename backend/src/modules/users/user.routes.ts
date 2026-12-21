import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../shared/validation/validate.middleware.js';
import { zUuid } from '../../shared/validation/custom-types.js';
import {
  requireAuth,
  requireCsrf,
  requirePasswordChanged,
} from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import {
  changeUserStatusSchema,
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userIdParamSchema,
} from './user.dto.js';
import { userController } from './user.controller.js';

const setUserRolesSchema = z.object({
  roleIds: z.array(zUuid).max(50),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
});

const setUserResourceScopesSchema = z.object({
  assignments: z
    .array(
      z.object({
        resourceType: z.enum(['driver', 'vehicle']),
        resourceId: zUuid,
      })
    )
    .max(200),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
});

const router = Router();

router.use(requireAuth(), requirePasswordChanged, requireCsrf);

router.get(
  '/',
  requirePermission('iam.users.read'),
  validate({ query: listUsersQuerySchema }),
  userController.listUsers
);

router.get(
  '/:id',
  requirePermission('iam.users.read'),
  validate({ params: userIdParamSchema }),
  userController.getUserById
);

router.post(
  '/',
  requirePermission('iam.users.create'),
  validate({ body: createUserSchema }),
  userController.createUser
);

router.patch(
  '/:id',
  requirePermission('iam.users.update'),
  validate({ params: userIdParamSchema, body: updateUserSchema }),
  userController.updateUser
);

router.patch(
  '/:id/status',
  requirePermission('iam.users.status'),
  validate({ params: userIdParamSchema, body: changeUserStatusSchema }),
  userController.changeUserStatus
);

router.post(
  '/:id/resend-activation',
  requirePermission('iam.users.update'),
  validate({ params: userIdParamSchema }),
  userController.resendActivation
);

router.get(
  '/:id/roles',
  requirePermission('iam.users.read'),
  validate({ params: userIdParamSchema }),
  userController.getUserRoles
);

router.put(
  '/:id/roles',
  requirePermission('iam.users.assign_roles'),
  validate({ params: userIdParamSchema, body: setUserRolesSchema }),
  userController.setUserRoles
);

router.get(
  '/:id/resource-scopes',
  requirePermission('iam.users.read'),
  validate({ params: userIdParamSchema }),
  userController.getUserResourceScopes
);

router.put(
  '/:id/resource-scopes',
  requirePermission('iam.users.assign_scopes'),
  validate({ params: userIdParamSchema, body: setUserResourceScopesSchema }),
  userController.setUserResourceScopes
);

router.get(
  '/:id/effective-permissions',
  requirePermission('iam.users.read'),
  validate({ params: userIdParamSchema }),
  userController.getUserEffectivePermissions
);

export const userRouter = router;
