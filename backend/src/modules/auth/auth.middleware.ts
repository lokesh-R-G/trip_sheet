import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/index.js';
import { sessionService } from '../sessions/session.service.js';
import { getSecurityConfig } from '../sessions/session.types.js';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

/**
 * Authenticates the request using the HttpOnly session cookie.
 * Set `touchActivity: false` for passive status checks (/auth/me) so
 * background polling does not indefinitely extend idle sessions.
 */
export function requireAuth(options: { touchActivity?: boolean } = {}) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const config = getSecurityConfig();
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[config.sessionCookieName];

      const authContext = await sessionService.validateSessionToken(rawToken, {
        touchActivity: options.touchActivity ?? true,
      });

      req.auth = authContext;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces mandatory first-login password change on the backend.
 * Restricted sessions (mustChangePassword = true) are rejected with 403.
 */
export function requirePasswordChanged(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    next(new UnauthorizedError('Authentication required.'));
    return;
  }
  if (req.auth.user.mustChangePassword) {
    next(
      new ForbiddenError(
        'Password change is required before accessing this resource.'
      )
    );
    return;
  }
  next();
}

/**
 * Temporary Phase 2 bootstrap administrator authorization guard.
 * Derives privilege strictly from the verified database-backed user context.
 * Will be replaced by database-driven RBAC permissions in Phase 5/6.
 */
export function requireBootstrapAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.auth) {
    next(new UnauthorizedError('Authentication required.'));
    return;
  }
  if (!req.auth.user.isBootstrapAdmin) {
    next(new ForbiddenError('Bootstrap administrator privileges are required.'));
    return;
  }
  next();
}

/**
 * Double-submit cookie CSRF protection for state-changing authenticated requests.
 */
export function requireCsrf(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const config = getSecurityConfig();
  const cookies = parseCookies(req.headers.cookie);
  const cookieCsrf = cookies[config.csrfCookieName];
  const headerCsrf = req.headers['x-csrf-token'];

  if (
    !cookieCsrf ||
    typeof headerCsrf !== 'string' ||
    headerCsrf.length < 16 ||
    cookieCsrf !== headerCsrf
  ) {
    next(new ForbiddenError('Invalid or missing CSRF token.'));
    return;
  }

  next();
}
