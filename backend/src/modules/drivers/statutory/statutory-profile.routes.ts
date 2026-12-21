import { Router } from 'express';
import { prisma, handlePrismaError, runInTransaction } from '../../../shared/database/prisma.js';
import { z } from 'zod';
import { zUuid } from '../../../shared/validation/custom-types.js';
import { validate } from '../../../shared/validation/validate.middleware.js';
import { AuditEventBuilder } from '../../audit/audit-event.builder.js';
import { auditRepository } from '../../audit/audit.repository.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../../auth/auth.middleware.js';
import { requirePermission } from '../../authorization/authorization.middleware.js';
import { authorizationService } from '../../authorization/authorization.service.js';
import { ForbiddenError } from '../../../shared/errors/index.js';

export const statutoryProfileRouter = Router();

const updateProfileSchema = z.object({
  pfEnabled: z.boolean().optional(),
  usePfCeiling: z.boolean().optional(),
  pfCeilingAmount: z.number().nullable().optional(),
  isFresher: z.boolean().optional(),
  isExistingPensionMember: z.boolean().optional(),
  wantsPf: z.boolean().optional(),
  wantsPension: z.boolean().optional(),
  esiEnabled: z.boolean().optional(),
  ptEnabled: z.boolean().optional(),
  ptState: z.string().nullable().optional(),
  uanNumber: z.string().nullable().optional(),
  esiNumber: z.string().nullable().optional(),
  status: z.enum(['active', 'inactive']).optional(),
  effectiveFrom: z.string().optional(),
  reason: z.string().min(3, 'Audit reason is required for updating statutory profile'),
});

const driverIdParamSchema = z.object({
  driverId: zUuid,
});

/**
 * GET /api/v1/drivers/:driverId/statutory-profile
 */
statutoryProfileRouter.get(
  '/drivers/:driverId/statutory-profile',
  requireAuth(),
  requirePasswordChanged,
  requirePermission('drivers.statutory.read'),
  validate({ params: driverIdParamSchema }),
  async (req, res, next) => {
    try {
      const { driverId } = req.params;
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'drivers.statutory.read', driverId)) {
        return next(new ForbiddenError('You do not have access to this driver statutory profile.'));
      }
      let profile = await prisma.driverStatutoryProfile.findUnique({
        where: { driverId },
      });

      if (!profile) {
        // Return default profile if none created yet
        return res.status(200).json({
          success: true,
          data: {
            driverId,
            pfEnabled: true,
            usePfCeiling: true,
            pfCeilingAmount: 15000,
            isFresher: true,
            isExistingPensionMember: false,
            wantsPf: true,
            wantsPension: true,
            esiEnabled: true,
            ptEnabled: false,
            ptState: null,
            uanNumber: null,
            esiNumber: null,
            status: 'active',
            isDefault: true,
          },
        });
      }

      return res.status(200).json({
        success: true,
        data: profile,
      });
    } catch (err) {
      return handlePrismaError(err, 'DriverStatutoryProfile');
    }
  }
);

/**
 * PUT /api/v1/drivers/:driverId/statutory-profile
 */
statutoryProfileRouter.put(
  '/drivers/:driverId/statutory-profile',
  requireAuth(),
  requirePasswordChanged,
  requireCsrf,
  requirePermission('drivers.statutory.update'),
  validate({ params: driverIdParamSchema, body: updateProfileSchema }),
  async (req, res, next) => {
    try {
      const { driverId } = req.params;
      if (!authorizationService.canAccessDriverRecord(req.authz!, 'drivers.statutory.update', driverId)) {
        return next(new ForbiddenError('You do not have permission to update this driver statutory profile.'));
      }
      const data = req.body;
      const actor = `${req.auth!.user.userCode} (${req.auth!.user.id})`;

      const result = await runInTransaction(async (tx) => {
        const existing = await tx.driverStatutoryProfile.findUnique({
          where: { driverId },
        });

        const effectiveFrom = data.effectiveFrom ? new Date(data.effectiveFrom) : new Date();

        const upserted = await tx.driverStatutoryProfile.upsert({
          where: { driverId },
          create: {
            driverId,
            pfEnabled: data.pfEnabled ?? true,
            usePfCeiling: data.usePfCeiling ?? true,
            pfCeilingAmount: data.pfCeilingAmount ?? 15000,
            isFresher: data.isFresher ?? true,
            isExistingPensionMember: data.isExistingPensionMember ?? false,
            wantsPf: data.wantsPf ?? true,
            wantsPension: data.wantsPension ?? true,
            esiEnabled: data.esiEnabled ?? true,
            ptEnabled: data.ptEnabled ?? false,
            ptState: data.ptState ?? null,
            uanNumber: data.uanNumber ?? null,
            esiNumber: data.esiNumber ?? null,
            status: data.status ?? 'active',
            effectiveFrom,
          },
          update: {
            ...(data.pfEnabled !== undefined ? { pfEnabled: data.pfEnabled } : {}),
            ...(data.usePfCeiling !== undefined ? { usePfCeiling: data.usePfCeiling } : {}),
            ...(data.pfCeilingAmount !== undefined ? { pfCeilingAmount: data.pfCeilingAmount } : {}),
            ...(data.isFresher !== undefined ? { isFresher: data.isFresher } : {}),
            ...(data.isExistingPensionMember !== undefined ? { isExistingPensionMember: data.isExistingPensionMember } : {}),
            ...(data.wantsPf !== undefined ? { wantsPf: data.wantsPf } : {}),
            ...(data.wantsPension !== undefined ? { wantsPension: data.wantsPension } : {}),
            ...(data.esiEnabled !== undefined ? { esiEnabled: data.esiEnabled } : {}),
            ...(data.ptEnabled !== undefined ? { ptEnabled: data.ptEnabled } : {}),
            ...(data.ptState !== undefined ? { ptState: data.ptState } : {}),
            ...(data.uanNumber !== undefined ? { uanNumber: data.uanNumber } : {}),
            ...(data.esiNumber !== undefined ? { esiNumber: data.esiNumber } : {}),
            ...(data.status !== undefined ? { status: data.status } : {}),
            ...(data.effectiveFrom ? { effectiveFrom } : {}),
          },
        });

        const auditEvent = new AuditEventBuilder()
          .setEntity('DriverStatutoryProfile', upserted.id, `Driver ${driverId}`)
          .setAction(existing ? 'STATUTORY_PROFILE_UPDATED' : 'STATUTORY_PROFILE_CREATED')
          .setPreviousValue(JSON.parse(JSON.stringify(existing || {})))
          .setNewValue(JSON.parse(JSON.stringify(upserted)))
          .setReason(data.reason)
          .setActor(actor as string)
          .build();

        await auditRepository.create(auditEvent, tx);
        return upserted;
      });

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      return handlePrismaError(err, 'DriverStatutoryProfile');
    }
  }
);
