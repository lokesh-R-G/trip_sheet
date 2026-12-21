import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { getSecurityConfig } from '../sessions/session.types.js';
import { sessionService } from '../sessions/session.service.js';
import { securityPolicyResolver } from '../security-settings/security-policy.resolver.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { parseCookies } from './auth.middleware.js';
import { authService, AuthService } from './auth.service.js';

function setSessionCookies(res: Response, rawToken: string, absoluteExpiresAt: Date): void {
  const config = getSecurityConfig();
  const isProd = process.env.NODE_ENV === 'production';

  res.cookie(config.sessionCookieName, rawToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api',
    expires: absoluteExpiresAt,
  });

  // Double-submit CSRF cookie (readable by same-origin frontend JS)
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  res.cookie(config.csrfCookieName, csrfToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    expires: absoluteExpiresAt,
  });
}

function clearSessionCookies(res: Response): void {
  const config = getSecurityConfig();
  const isProd = process.env.NODE_ENV === 'production';

  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api',
  });
  res.clearCookie(config.csrfCookieName, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
  });
}

export class AuthController {
  constructor(private readonly service: AuthService = authService) {}

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const userAgent = req.headers['user-agent'];
      const result = await this.service.login(req.body, { ipAddress, userAgent });

      setSessionCookies(res, result.rawToken, new Date(result.session.absoluteExpiresAt));

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          mustChangePassword: result.mustChangePassword,
          session: result.session,
          sessionWarningMinutes: result.sessionWarningMinutes,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      // Ensure CSRF cookie is present for active sessions
      const config = getSecurityConfig();
      const cookies = parseCookies(req.headers.cookie);
      if (!cookies[config.csrfCookieName]) {
        const isProd = process.env.NODE_ENV === 'production';
        res.cookie(config.csrfCookieName, crypto.randomBytes(24).toString('base64url'), {
          httpOnly: false,
          secure: isProd,
          sameSite: 'lax',
          path: '/',
          expires: auth.session.absoluteExpiresAt,
        });
      }

      const policy = await securityPolicyResolver.getPolicy();

      res.status(200).json({
        success: true,
        data: {
          user: {
            id: auth.user.id,
            userCode: auth.user.userCode,
            fullName: auth.user.fullName,
            email: auth.user.email,
            driverId: auth.user.driverId,
            isBootstrapAdmin: auth.user.isBootstrapAdmin,
          },
          mustChangePassword: auth.user.mustChangePassword,
          session: {
            expiresAt: auth.session.expiresAt.toISOString(),
            absoluteExpiresAt: auth.session.absoluteExpiresAt.toISOString(),
          },
          sessionWarningMinutes: policy.sessionWarningMinutes,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const userAgent = req.headers['user-agent'];

      const result = await this.service.changePassword(
        auth.user.id,
        auth.session.id,
        req.body,
        { ipAddress, userAgent }
      );

      setSessionCookies(res, result.rawToken, new Date(result.session.absoluteExpiresAt));

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          mustChangePassword: result.mustChangePassword,
          session: result.session,
          sessionWarningMinutes: result.sessionWarningMinutes,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const config = getSecurityConfig();
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[config.sessionCookieName];
      const ipAddress = req.ip || req.socket.remoteAddress;

      await this.service.logout(rawToken, {
        userId: req.auth?.user.id,
        userCode: req.auth?.user.userCode,
        fullName: req.auth?.user.fullName,
        ipAddress,
      });

      clearSessionCookies(res);

      res.status(200).json({
        success: true,
        data: { loggedOut: true },
      });
    } catch (err) {
      next(err);
    }
  };

  public requestActivation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await this.service.requestActivationOtp(req.body.userCode, ipAddress);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public completeActivation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await this.service.completeAccountActivation(req.body, ipAddress);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await this.service.forgotPassword(req.body.userCode, ipAddress);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public completePasswordReset = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ipAddress = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await this.service.completePasswordReset(req.body, ipAddress);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public touchActivity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const updated = await sessionService.touchMeaningfulActivity(
        auth.session.id,
        auth.session.absoluteExpiresAt,
        auth.session.lastActivityAt
      );
      res.status(200).json({ success: true, data: { session: updated } });
    } catch (err) {
      next(err);
    }
  };

  public listMySessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const sessions = await sessionService.listPersonalSessions(auth.user.id, auth.session.id);
      res.status(200).json({ success: true, data: sessions });
    } catch (err) {
      next(err);
    }
  };

  public revokeMySession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const ipAddress = req.ip || req.socket.remoteAddress;
      await sessionService.revokePersonalSession(
        auth.user.id,
        req.params.sessionId,
        auth.user.userCode,
        ipAddress
      );
      if (req.params.sessionId === auth.session.id) {
        clearSessionCookies(res);
      }
      res.status(200).json({
        success: true,
        data: { revoked: true, currentSessionRevoked: req.params.sessionId === auth.session.id },
      });
    } catch (err) {
      next(err);
    }
  };

  public revokeOtherSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const count = await sessionService.revokeOtherPersonalSessions(
        auth.user.id,
        auth.session.id,
        auth.user.userCode,
        ipAddress
      );
      res.status(200).json({ success: true, data: { revokedCount: count } });
    } catch (err) {
      next(err);
    }
  };

  public myPermissions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authz = await authorizationService.resolveForUser(req.auth!.user.id);
      res.status(200).json({ success: true, data: authz });
    } catch (err) {
      next(err);
    }
  };
}

export const authController = new AuthController();
