import { AppError } from '../../shared/errors/index.js';

export type OtpPurpose = 'account_activation' | 'password_reset';

export interface OtpSecurityConfig {
  otpLength: number;
  otpValidityMinutes: number;
  maxVerificationAttempts: number;
  resendCooldownSeconds: number;
  maxRequestsPerAccountPerHour: number;
  maxRequestsPerIpPerHour: number;
}

/**
 * Centralized Phase 3 OTP security defaults.
 * Replaceable by database-driven SecuritySettings during Phase 4.
 */
export function getOtpSecurityConfig(): OtpSecurityConfig {
  return {
    otpLength: 6,
    otpValidityMinutes: 10,
    maxVerificationAttempts: 5,
    resendCooldownSeconds: 60,
    maxRequestsPerAccountPerHour: 5,
    maxRequestsPerIpPerHour: 20,
  };
}

export function getOtpHmacSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET?.trim() || '';
  if (secret.length < 32) {
    throw new AppError(
      'OTP_HMAC_SECRET is missing or shorter than 32 characters.',
      500,
      'OTP_CONFIG_ERROR'
    );
  }
  return secret;
}
