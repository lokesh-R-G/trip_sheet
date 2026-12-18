import { DomainValidationError } from '../../shared/errors/index.js';

export const POLICY_BOUNDARIES = {
  idleTimeoutMinutes: { min: 5, max: 480 },
  absoluteLifetimeHours: { min: 1, max: 168 },
  activityThrottleSeconds: { min: 10, max: 300 },
  sessionWarningMinutes: { min: 0, max: 15 },
  maxConcurrentSessions: { min: 1, max: 20 },
  maxFailedLoginAttempts: { min: 3, max: 10 },
  lockoutDurationMinutes: { min: 5, max: 120 },
  rateLimitMaxPerIp: { min: 5, max: 200 },
  rateLimitMaxPerUser: { min: 3, max: 50 },
  rateLimitWindowMinutes: { min: 1, max: 60 },
  minPasswordLength: { min: 12, max: 64 },
  otpLength: { min: 6, max: 8 },
  otpValidityMinutes: { min: 2, max: 15 },
  maxOtpAttempts: { min: 3, max: 10 },
  otpResendCooldownSeconds: { min: 30, max: 300 },
  maxOtpPerAccountPerHour: { min: 1, max: 10 },
  maxOtpPerIpPerHour: { min: 1, max: 100 },
} as const;

export interface ResolvedSecurityPolicy {
  id: string;
  version: number;
  idleTimeoutMinutes: number;
  absoluteLifetimeHours: number;
  activityThrottleSeconds: number;
  sessionWarningMinutes: number;
  maxConcurrentSessions: number;
  concurrentSessionPolicy: 'deny_new' | 'evict_oldest';
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
  rateLimitMaxPerIp: number;
  rateLimitMaxPerUser: number;
  rateLimitWindowMinutes: number;
  minPasswordLength: number;
  maxBcryptBytes: number;
  rejectCommonPasswords: boolean;
  prohibitPasswordReuse: boolean;
  otpLength: number;
  otpValidityMinutes: number;
  maxOtpAttempts: number;
  otpResendCooldownSeconds: number;
  maxOtpPerAccountPerHour: number;
  maxOtpPerIpPerHour: number;
}

function checkRange(name: string, val: number, bounds: { min: number; max: number }, errors: string[]) {
  if (!Number.isInteger(val) || val < bounds.min || val > bounds.max) {
    errors.push(`${name} must be an integer between ${bounds.min} and ${bounds.max}.`);
  }
}

export function validateSecurityPolicyValues(policy: ResolvedSecurityPolicy): void {
  const errors: string[] = [];

  checkRange('idleTimeoutMinutes', policy.idleTimeoutMinutes, POLICY_BOUNDARIES.idleTimeoutMinutes, errors);
  checkRange('absoluteLifetimeHours', policy.absoluteLifetimeHours, POLICY_BOUNDARIES.absoluteLifetimeHours, errors);
  checkRange('activityThrottleSeconds', policy.activityThrottleSeconds, POLICY_BOUNDARIES.activityThrottleSeconds, errors);
  checkRange('sessionWarningMinutes', policy.sessionWarningMinutes, POLICY_BOUNDARIES.sessionWarningMinutes, errors);
  checkRange('maxConcurrentSessions', policy.maxConcurrentSessions, POLICY_BOUNDARIES.maxConcurrentSessions, errors);
  checkRange('maxFailedLoginAttempts', policy.maxFailedLoginAttempts, POLICY_BOUNDARIES.maxFailedLoginAttempts, errors);
  checkRange('lockoutDurationMinutes', policy.lockoutDurationMinutes, POLICY_BOUNDARIES.lockoutDurationMinutes, errors);
  checkRange('rateLimitMaxPerIp', policy.rateLimitMaxPerIp, POLICY_BOUNDARIES.rateLimitMaxPerIp, errors);
  checkRange('rateLimitMaxPerUser', policy.rateLimitMaxPerUser, POLICY_BOUNDARIES.rateLimitMaxPerUser, errors);
  checkRange('rateLimitWindowMinutes', policy.rateLimitWindowMinutes, POLICY_BOUNDARIES.rateLimitWindowMinutes, errors);
  checkRange('minPasswordLength', policy.minPasswordLength, POLICY_BOUNDARIES.minPasswordLength, errors);
  checkRange('otpLength', policy.otpLength, POLICY_BOUNDARIES.otpLength, errors);
  checkRange('otpValidityMinutes', policy.otpValidityMinutes, POLICY_BOUNDARIES.otpValidityMinutes, errors);
  checkRange('maxOtpAttempts', policy.maxOtpAttempts, POLICY_BOUNDARIES.maxOtpAttempts, errors);
  checkRange('otpResendCooldownSeconds', policy.otpResendCooldownSeconds, POLICY_BOUNDARIES.otpResendCooldownSeconds, errors);
  checkRange('maxOtpPerAccountPerHour', policy.maxOtpPerAccountPerHour, POLICY_BOUNDARIES.maxOtpPerAccountPerHour, errors);
  checkRange('maxOtpPerIpPerHour', policy.maxOtpPerIpPerHour, POLICY_BOUNDARIES.maxOtpPerIpPerHour, errors);

  if (policy.concurrentSessionPolicy !== 'deny_new' && policy.concurrentSessionPolicy !== 'evict_oldest') {
    errors.push('concurrentSessionPolicy must be "deny_new" or "evict_oldest".');
  }

  if (policy.maxBcryptBytes !== 72) {
    errors.push('maxBcryptBytes is a mandatory security invariant and must remain 72.');
  }

  // Cross-field invariants
  if (policy.idleTimeoutMinutes > policy.absoluteLifetimeHours * 60) {
    errors.push('idleTimeoutMinutes cannot exceed absoluteLifetimeHours.');
  }
  if (policy.sessionWarningMinutes >= policy.idleTimeoutMinutes) {
    errors.push('sessionWarningMinutes must be strictly less than idleTimeoutMinutes.');
  }
  if (policy.activityThrottleSeconds >= policy.idleTimeoutMinutes * 60) {
    errors.push('activityThrottleSeconds must be less than idleTimeoutMinutes.');
  }
  if (policy.minPasswordLength > policy.maxBcryptBytes) {
    errors.push('minPasswordLength cannot exceed 72-byte bcrypt limit.');
  }

  if (errors.length > 0) {
    throw new DomainValidationError(
      errors.join(' '),
      errors.map((message) => ({ message }))
    );
  }
}
