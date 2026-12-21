import { Router } from 'express';
import { validate } from '../../shared/validation/validate.middleware.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import {
  assignRolePermissionsSchema,
  createRoleSchema,
  listRolesQuerySchema,
  roleIdParamSchema,
  roleNarrationSchema,
  updateRoleSchema,
} from './role.dto.js';
import { roleController } from './role.controller.js';

export const roleRouter = Router();
roleRouter.use(requireAuth(), requirePasswordChanged, requireCsrf);

roleRouter.get(
  '/',
  requirePermission('iam.roles.read'),
  validate({ query: listRolesQuerySchema }),
  roleController.listRoles
);

roleRouter.post(
  '/',
  requirePermission('iam.roles.create'),
  validate({ body: createRoleSchema }),
  roleController.createRole
);

roleRouter.get(
  '/:id',
  requirePermission('iam.roles.read'),
  validate({ params: roleIdParamSchema }),
  roleController.getRoleById
);

roleRouter.patch(
  '/:id',
  requirePermission('iam.roles.update'),
  validate({ params: roleIdParamSchema, body: updateRoleSchema }),
  roleController.updateRole
);

roleRouter.post(
  '/:id/archive',
  requirePermission('iam.roles.archive'),
  validate({ params: roleIdParamSchema, body: roleNarrationSchema }),
  roleController.archiveRole
);

roleRouter.post(
  '/:id/restore',
  requirePermission('iam.roles.archive'),
  validate({ params: roleIdParamSchema, body: roleNarrationSchema }),
  roleController.restoreRole
);

roleRouter.get(
  '/:id/permissions',
  requirePermission('iam.roles.read'),
  validate({ params: roleIdParamSchema }),
  roleController.getRolePermissions
);

roleRouter.put(
  '/:id/permissions',
  requirePermission('iam.roles.assign_permissions'),
  validate({ params: roleIdParamSchema, body: assignRolePermissionsSchema }),
  roleController.assignPermissions
);

roleRouter.get(
  '/:id/users',
  requirePermission('iam.roles.read'),
  validate({ params: roleIdParamSchema }),
  roleController.getRoleUsers
);

export const permissionRouter = Router();
permissionRouter.use(requireAuth(), requirePasswordChanged);
permissionRouter.get(
  '/',
  requirePermission('iam.permissions.read'),
  roleController.listPermissions
);

export const accessScopeRouter = Router();
accessScopeRouter.use(requireAuth(), requirePasswordChanged);
accessScopeRouter.get(
  '/',
  requirePermission('iam.permissions.read'),
  roleController.listAccessScopes
);
