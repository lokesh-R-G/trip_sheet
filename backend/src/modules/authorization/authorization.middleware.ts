import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/index.js';
import { authorizationService } from './authorization.service.js';

/**
 * Resolves effective permissions for the authenticated user and enforces
 * the specified permission code (default-deny).
 */
export function requirePermission(permissionCode: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required.');
      }
      const ctx = await authorizationService.resolveForUser(req.auth.user.id);
      req.authz = ctx;

      if (!authorizationService.hasPermission(ctx, permissionCode)) {
        throw new ForbiddenError(`Missing required permission: ${permissionCode}`);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Resolves effective permissions and allows access if the user holds at least
 * one of the listed permission codes.
 */
export function requireAnyPermission(permissionCodes: string[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required.');
      }
      const ctx = await authorizationService.resolveForUser(req.auth.user.id);
      req.authz = ctx;

      if (!authorizationService.hasAnyPermission(ctx, permissionCodes)) {
        throw new ForbiddenError(
          `Missing required permission (one of: ${permissionCodes.join(', ')})`
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
