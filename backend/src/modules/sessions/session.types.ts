export interface SecurityConfig {
  idleTimeoutMinutes: number;
  absoluteLifetimeHours: number;
  activityThrottleSeconds: number;
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
  rateLimitWindowMs: number;
  rateLimitMaxPerIp: number;
  rateLimitMaxPerUser: number;
  sessionCookieName: string;
  csrfCookieName: string;
}

/**
 * Centralized Phase 2 security defaults.
 * Replaceable by database-driven SecuritySettings during Phase 4.
 */
export function getSecurityConfig(): SecurityConfig {
  return {
    idleTimeoutMinutes: 30,
    absoluteLifetimeHours: 12,
    activityThrottleSeconds: 60,
    maxFailedLoginAttempts: 5,
    lockoutDurationMinutes: 15,
    rateLimitWindowMs: 15 * 60 * 1000,
    rateLimitMaxPerIp: 30,
    rateLimitMaxPerUser: 10,
    sessionCookieName: 'ts_session',
    csrfCookieName: 'ts_csrf',
  };
}

export interface AuthenticatedUserContext {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  status: string;
  driverId: string | null;
  isBootstrapAdmin: boolean;
  mustChangePassword: boolean;
}

export interface SessionContext {
  id: string;
  userId: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  lastActivityAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        user: AuthenticatedUserContext;
        session: SessionContext;
      };
    }
  }
}
