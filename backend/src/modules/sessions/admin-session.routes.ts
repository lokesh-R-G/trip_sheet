import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validate } from '../../shared/validation/validate.middleware.js';
import { zUuid } from '../../shared/validation/custom-types.js';
import {
  requireAuth,
  requireCsrf,
  requirePasswordChanged,
} from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';
import { sessionService } from './session.service.js';

const listAdminSessionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  userId: zUuid.optional(),
  state: z.enum(['active', 'expired', 'revoked']).optional(),
});

const revokeBodySchema = z.object({
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters.').max(500),
});

const router = Router();
router.use(requireAuth(), requirePasswordChanged, requireCsrf);

router.get(
  '/sessions',
  requirePermission('iam.sessions.read'),
  validate({ query: listAdminSessionsQuerySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as z.infer<typeof listAdminSessionsQuerySchema>;
      const result = await sessionService.listAdminSessions(q);
      res.status(200).json({
        success: true,
        data: result.sessions,
        meta: { total: result.total, page: result.page, limit: result.limit },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/users/:userId/sessions',
  requirePermission('iam.sessions.read'),
  validate({ params: z.object({ userId: zUuid }) }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await sessionService.listAdminSessions({
        page: 1,
        limit: 50,
        userId: req.params.userId,
      });
      res.status(200).json({ success: true, data: result.sessions });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/sessions/:sessionId/revoke',
  requirePermission('iam.sessions.revoke'),
  validate({ params: z.object({ sessionId: zUuid }), body: revokeBodySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      await sessionService.adminRevokeSession(
        req.params.sessionId,
        req.body.reason,
        req.auth!.user,
        req.auth!.session.id,
        ip
      );
      res.status(200).json({ success: true, data: { revoked: true } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/users/:userId/sessions/revoke-all',
  requirePermission('iam.sessions.revoke'),
  validate({ params: z.object({ userId: zUuid }), body: revokeBodySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const count = await sessionService.adminRevokeAllUserSessions(
        req.params.userId,
        req.body.reason,
        req.auth!.user,
        req.auth!.session.id,
        ip
      );
      res.status(200).json({ success: true, data: { revokedCount: count } });
    } catch (err) {
      next(err);
    }
  }
);

export const adminSessionRouter = router;
