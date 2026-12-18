import { z } from 'zod';

const LOGIN_USER_CODE_REGEX = /^(0001|\d{6,8})$/;

export const loginSchema = z.object({
  userCode: z
    .string()
    .trim()
    .refine((val) => LOGIN_USER_CODE_REGEX.test(val), {
      message: 'User ID must be a valid 6–8 digit numeric ID (or bootstrap admin ID).',
    }),
  password: z
    .string()
    .min(1, 'Password is required.')
    .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
      message: 'Password exceeds the maximum 72-byte bcrypt limit.',
    }),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Current password is required.')
      .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
        message: 'Current password exceeds the maximum 72-byte bcrypt limit.',
      }),
    newPassword: z
      .string()
      .min(12, 'New password must be at least 12 characters long.')
      .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
        message: 'New password must not exceed 72 UTF-8 bytes.',
      }),
    confirmPassword: z.string().min(1, 'Password confirmation is required.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation password do not match.',
    path: ['confirmPassword'],
  });

export type LoginDTO = z.infer<typeof loginSchema>;
export type ChangePasswordDTO = z.infer<typeof changePasswordSchema>;

const NORMAL_USER_CODE_REGEX = /^\d{6,8}$/;
const OTP_CODE_REGEX = /^\d{6,8}$/;

export const activationRequestSchema = z.object({
  userCode: z
    .string()
    .trim()
    .refine((val) => val !== '0001' && NORMAL_USER_CODE_REGEX.test(val), {
      message: 'User ID must be a valid 6–8 digit numeric ID.',
    }),
});

export const activationCompleteSchema = z
  .object({
    userCode: z
      .string()
      .trim()
      .refine((val) => val !== '0001' && NORMAL_USER_CODE_REGEX.test(val), {
        message: 'User ID must be a valid 6–8 digit numeric ID.',
      }),
    otp: z
      .string()
      .trim()
      .refine((val) => OTP_CODE_REGEX.test(val), {
        message: 'OTP must be 6 to 8 numeric digits.',
      }),
    newPassword: z
      .string()
      .min(12, 'New password must be at least 12 characters long.')
      .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
        message: 'New password must not exceed 72 UTF-8 bytes.',
      }),
    confirmPassword: z.string().min(1, 'Password confirmation is required.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation password do not match.',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  userCode: z
    .string()
    .trim()
    .refine((val) => LOGIN_USER_CODE_REGEX.test(val), {
      message: 'User ID must be a valid 6–8 digit numeric ID.',
    }),
});

export const resetPasswordCompleteSchema = z
  .object({
    userCode: z
      .string()
      .trim()
      .refine((val) => LOGIN_USER_CODE_REGEX.test(val), {
        message: 'User ID must be a valid 6–8 digit numeric ID.',
      }),
    otp: z
      .string()
      .trim()
      .refine((val) => OTP_CODE_REGEX.test(val), {
        message: 'OTP must be 6 to 8 numeric digits.',
      }),
    newPassword: z
      .string()
      .min(12, 'New password must be at least 12 characters long.')
      .refine((val) => Buffer.byteLength(val, 'utf8') <= 72, {
        message: 'New password must not exceed 72 UTF-8 bytes.',
      }),
    confirmPassword: z.string().min(1, 'Password confirmation is required.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation password do not match.',
    path: ['confirmPassword'],
  });

export type ActivationRequestDTO = z.infer<typeof activationRequestSchema>;
export type ActivationCompleteDTO = z.infer<typeof activationCompleteSchema>;
export type ForgotPasswordDTO = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordCompleteDTO = z.infer<typeof resetPasswordCompleteSchema>;
