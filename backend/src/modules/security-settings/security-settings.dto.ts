import { z } from 'zod';
import { POLICY_BOUNDARIES } from './security-policy.validator.js';

export const updateSecuritySettingsSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(3, 'Change reason must be at least 3 characters.').max(500),
    idleTimeoutMinutes: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.idleTimeoutMinutes.min)
      .max(POLICY_BOUNDARIES.idleTimeoutMinutes.max)
      .optional(),
    absoluteLifetimeHours: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.absoluteLifetimeHours.min)
      .max(POLICY_BOUNDARIES.absoluteLifetimeHours.max)
      .optional(),
    activityThrottleSeconds: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.activityThrottleSeconds.min)
      .max(POLICY_BOUNDARIES.activityThrottleSeconds.max)
      .optional(),
    sessionWarningMinutes: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.sessionWarningMinutes.min)
      .max(POLICY_BOUNDARIES.sessionWarningMinutes.max)
      .optional(),
    maxConcurrentSessions: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.maxConcurrentSessions.min)
      .max(POLICY_BOUNDARIES.maxConcurrentSessions.max)
      .optional(),
    concurrentSessionPolicy: z.enum(['deny_new', 'evict_oldest']).optional(),
    maxFailedLoginAttempts: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.maxFailedLoginAttempts.min)
      .max(POLICY_BOUNDARIES.maxFailedLoginAttempts.max)
      .optional(),
    lockoutDurationMinutes: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.lockoutDurationMinutes.min)
      .max(POLICY_BOUNDARIES.lockoutDurationMinutes.max)
      .optional(),
    rateLimitMaxPerIp: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.rateLimitMaxPerIp.min)
      .max(POLICY_BOUNDARIES.rateLimitMaxPerIp.max)
      .optional(),
    rateLimitMaxPerUser: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.rateLimitMaxPerUser.min)
      .max(POLICY_BOUNDARIES.rateLimitMaxPerUser.max)
      .optional(),
    rateLimitWindowMinutes: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.rateLimitWindowMinutes.min)
      .max(POLICY_BOUNDARIES.rateLimitWindowMinutes.max)
      .optional(),
    minPasswordLength: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.minPasswordLength.min)
      .max(POLICY_BOUNDARIES.minPasswordLength.max)
      .optional(),
    rejectCommonPasswords: z.boolean().optional(),
    prohibitPasswordReuse: z.boolean().optional(),
    otpLength: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.otpLength.min)
      .max(POLICY_BOUNDARIES.otpLength.max)
      .optional(),
    otpValidityMinutes: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.otpValidityMinutes.min)
      .max(POLICY_BOUNDARIES.otpValidityMinutes.max)
      .optional(),
    maxOtpAttempts: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.maxOtpAttempts.min)
      .max(POLICY_BOUNDARIES.maxOtpAttempts.max)
      .optional(),
    otpResendCooldownSeconds: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.otpResendCooldownSeconds.min)
      .max(POLICY_BOUNDARIES.otpResendCooldownSeconds.max)
      .optional(),
    maxOtpPerAccountPerHour: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.maxOtpPerAccountPerHour.min)
      .max(POLICY_BOUNDARIES.maxOtpPerAccountPerHour.max)
      .optional(),
    maxOtpPerIpPerHour: z
      .number()
      .int()
      .min(POLICY_BOUNDARIES.maxOtpPerIpPerHour.min)
      .max(POLICY_BOUNDARIES.maxOtpPerIpPerHour.max)
      .optional(),
  })
  .strict();

export type UpdateSecuritySettingsDTO = z.infer<typeof updateSecuritySettingsSchema>;
