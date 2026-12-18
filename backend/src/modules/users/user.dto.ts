import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';

export const USER_STATUSES = ['pending_activation', 'active', 'inactive', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Normal users must have a 6-8 digit numeric User ID stored as a string
 * to preserve leading zeros (e.g., "000123", "123456", "00123456").
 * "0001" is reserved exclusively for the bootstrap super administrator.
 */
export const NORMAL_USER_CODE_REGEX = /^\d{6,8}$/;

export const createUserSchema = z.object({
  userCode: z
    .string()
    .trim()
    .refine((val) => val !== '0001', {
      message: 'User ID "0001" is reserved for the bootstrap super administrator.',
    })
    .refine((val) => NORMAL_USER_CODE_REGEX.test(val), {
      message: 'User ID must be exactly 6 to 8 numeric digits (leading zeros preserved).',
    }),
  fullName: z
    .string()
    .trim()
    .min(1, 'Full name cannot be empty')
    .max(255, 'Full name must be at most 255 characters'),
  email: z
    .string()
    .trim()
    .email('Must be a valid email address')
    .max(255, 'Email must be at most 255 characters')
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .max(30, 'Phone number must be at most 30 characters')
    .optional()
    .nullable(),
  driverId: zUuid.optional().nullable(),
});

export const updateUserSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Full name cannot be empty')
      .max(255, 'Full name must be at most 255 characters')
      .optional(),
    email: z
      .string()
      .trim()
      .email('Must be a valid email address')
      .max(255, 'Email must be at most 255 characters')
      .transform((v) => v.toLowerCase())
      .optional(),
    phone: z
      .string()
      .trim()
      .max(30, 'Phone number must be at most 30 characters')
      .optional()
      .nullable(),
    driverId: zUuid.optional().nullable(),
  })
  .strict();

export const changeUserStatusSchema = z.object({
  status: z.enum(['pending_activation', 'active', 'inactive', 'suspended']),
  reason: z.string().trim().max(500).optional(),
});

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['pending_activation', 'active', 'inactive', 'suspended']).optional(),
});

export const userIdParamSchema = z.object({
  id: zUuid,
});

export type CreateUserDTO = z.infer<typeof createUserSchema>;
export type UpdateUserDTO = z.infer<typeof updateUserSchema>;
export type ChangeUserStatusDTO = z.infer<typeof changeUserStatusSchema>;
export type ListUsersQueryDTO = z.infer<typeof listUsersQuerySchema>;

export interface UserResponseDTO {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  driverId: string | null;
  driver: {
    id: string;
    driverNumber: string;
    fullName: string;
    status: string;
  } | null;
  status: UserStatus;
  isActivated: boolean;
  activatedAt: string | null;
  isBootstrapAdmin: boolean;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  latestActivationEmail?: {
    status: string;
    attemptedAt: string;
    failureCode: string | null;
  } | null;
}
