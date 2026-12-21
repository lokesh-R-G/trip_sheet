import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';

export const roleIdParamSchema = z.object({
  id: zUuid,
});

export const listRolesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{2,59}$/, 'Role code must be 3–60 uppercase alphanumeric/underscore characters.'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
});

export const updateRoleSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).optional().nullable(),
    reason: z.string().trim().min(3, 'Reason is required.').max(500),
  })
  .strict();

export const roleNarrationSchema = z.object({
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
});

export const assignRolePermissionsSchema = z.object({
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(3, 'Reason is required.').max(500),
  grants: z
    .array(
      z.object({
        permissionCode: z.string().trim().min(1).max(100),
        scopeCodes: z
          .array(z.enum(['ALL', 'SELF', 'ASSIGNED_DRIVERS', 'ASSIGNED_VEHICLES', 'NONE']))
          .min(1),
      })
    )
    .max(200),
});

export type ListRolesQueryDTO = z.infer<typeof listRolesQuerySchema>;
export type CreateRoleDTO = z.infer<typeof createRoleSchema>;
export type UpdateRoleDTO = z.infer<typeof updateRoleSchema>;
export type AssignRolePermissionsDTO = z.infer<typeof assignRolePermissionsSchema>;
