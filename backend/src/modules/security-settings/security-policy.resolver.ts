import { AppError } from '../../shared/errors/index.js';
import {
  ResolvedSecurityPolicy,
  validateSecurityPolicyValues,
} from './security-policy.validator.js';
import { securitySettingsRepository } from './security-settings.repository.js';

const POLICY_CACHE_TTL_MS = 30 * 1000; // 30 seconds bounded TTL

/**
 * Authoritative database-backed security policy resolver with bounded caching.
 * Fails safely if the database policy is missing or invalid (never falls back to static defaults).
 */
export class SecurityPolicyResolver {
  private cachedPolicy: ResolvedSecurityPolicy | null = null;
  private cacheLoadedAtMs = 0;

  public invalidateCache(): void {
    this.cachedPolicy = null;
    this.cacheLoadedAtMs = 0;
  }

  public async getPolicy(forceRefresh = false): Promise<ResolvedSecurityPolicy> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedPolicy !== null &&
      now - this.cacheLoadedAtMs < POLICY_CACHE_TTL_MS
    ) {
      return this.cachedPolicy;
    }

    let row;
    try {
      row = await securitySettingsRepository.findGlobalPolicy();
    } catch (err) {
      throw new AppError(
        'Security policy could not be loaded from the database.',
        500,
        'SECURITY_POLICY_UNAVAILABLE'
      );
    }

    if (!row) {
      throw new AppError(
        'Global security policy is not initialized. Run security settings seed.',
        500,
        'SECURITY_POLICY_MISSING'
      );
    }

    const resolved: ResolvedSecurityPolicy = {
      id: row.id,
      version: row.version,
      idleTimeoutMinutes: row.idleTimeoutMinutes,
      absoluteLifetimeHours: row.absoluteLifetimeHours,
      activityThrottleSeconds: row.activityThrottleSeconds,
      sessionWarningMinutes: row.sessionWarningMinutes,
      maxConcurrentSessions: row.maxConcurrentSessions,
      concurrentSessionPolicy: row.concurrentSessionPolicy as 'deny_new' | 'evict_oldest',
      maxFailedLoginAttempts: row.maxFailedLoginAttempts,
      lockoutDurationMinutes: row.lockoutDurationMinutes,
      rateLimitMaxPerIp: row.rateLimitMaxPerIp,
      rateLimitMaxPerUser: row.rateLimitMaxPerUser,
      rateLimitWindowMinutes: row.rateLimitWindowMinutes,
      minPasswordLength: row.minPasswordLength,
      maxBcryptBytes: row.maxBcryptBytes,
      rejectCommonPasswords: row.rejectCommonPasswords,
      prohibitPasswordReuse: row.prohibitPasswordReuse,
      otpLength: row.otpLength,
      otpValidityMinutes: row.otpValidityMinutes,
      maxOtpAttempts: row.maxOtpAttempts,
      otpResendCooldownSeconds: row.otpResendCooldownSeconds,
      maxOtpPerAccountPerHour: row.maxOtpPerAccountPerHour,
      maxOtpPerIpPerHour: row.maxOtpPerIpPerHour,
    };

    try {
      validateSecurityPolicyValues(resolved);
    } catch {
      throw new AppError(
        'Stored global security policy failed integrity validation.',
        500,
        'SECURITY_POLICY_INVALID'
      );
    }

    this.cachedPolicy = resolved;
    this.cacheLoadedAtMs = now;
    return resolved;
  }
}

export const securityPolicyResolver = new SecurityPolicyResolver();
