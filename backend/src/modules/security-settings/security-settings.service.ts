import nodemailer from 'nodemailer';
import { prisma } from '../../shared/database/prisma.js';
import { AppError } from '../../shared/errors/index.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { getSmtpConfigStatus } from '../email/email.config.js';
import { AuthenticatedUserContext } from '../sessions/session.types.js';
import {
  POLICY_BOUNDARIES,
  ResolvedSecurityPolicy,
  validateSecurityPolicyValues,
} from './security-policy.validator.js';
import { securityPolicyResolver } from './security-policy.resolver.js';
import { UpdateSecuritySettingsDTO } from './security-settings.dto.js';
import { securitySettingsRepository } from './security-settings.repository.js';

export class SecuritySettingsService {
  public async getSettings() {
    const row = await securitySettingsRepository.findGlobalPolicy();
    if (!row) {
      throw new AppError(
        'Global security policy is not initialized.',
        500,
        'SECURITY_POLICY_MISSING'
      );
    }

    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      boundaries: POLICY_BOUNDARIES,
    };
  }

  public async updateSettings(
    input: UpdateSecuritySettingsDTO,
    actor: AuthenticatedUserContext,
    ipAddress?: string
  ) {
    const existing = await securitySettingsRepository.findGlobalPolicy();
    if (!existing) {
      throw new AppError(
        'Global security policy is not initialized.',
        500,
        'SECURITY_POLICY_MISSING'
      );
    }

    const { expectedVersion, reason, ...patch } = input;

    const candidate: ResolvedSecurityPolicy = {
      id: existing.id,
      version: existing.version,
      idleTimeoutMinutes: patch.idleTimeoutMinutes ?? existing.idleTimeoutMinutes,
      absoluteLifetimeHours: patch.absoluteLifetimeHours ?? existing.absoluteLifetimeHours,
      activityThrottleSeconds: patch.activityThrottleSeconds ?? existing.activityThrottleSeconds,
      sessionWarningMinutes: patch.sessionWarningMinutes ?? existing.sessionWarningMinutes,
      maxConcurrentSessions: patch.maxConcurrentSessions ?? existing.maxConcurrentSessions,
      concurrentSessionPolicy: (patch.concurrentSessionPolicy ??
        existing.concurrentSessionPolicy) as 'deny_new' | 'evict_oldest',
      maxFailedLoginAttempts: patch.maxFailedLoginAttempts ?? existing.maxFailedLoginAttempts,
      lockoutDurationMinutes: patch.lockoutDurationMinutes ?? existing.lockoutDurationMinutes,
      rateLimitMaxPerIp: patch.rateLimitMaxPerIp ?? existing.rateLimitMaxPerIp,
      rateLimitMaxPerUser: patch.rateLimitMaxPerUser ?? existing.rateLimitMaxPerUser,
      rateLimitWindowMinutes: patch.rateLimitWindowMinutes ?? existing.rateLimitWindowMinutes,
      minPasswordLength: patch.minPasswordLength ?? existing.minPasswordLength,
      maxBcryptBytes: existing.maxBcryptBytes,
      rejectCommonPasswords: patch.rejectCommonPasswords ?? existing.rejectCommonPasswords,
      prohibitPasswordReuse: patch.prohibitPasswordReuse ?? existing.prohibitPasswordReuse,
      otpLength: patch.otpLength ?? existing.otpLength,
      otpValidityMinutes: patch.otpValidityMinutes ?? existing.otpValidityMinutes,
      maxOtpAttempts: patch.maxOtpAttempts ?? existing.maxOtpAttempts,
      otpResendCooldownSeconds: patch.otpResendCooldownSeconds ?? existing.otpResendCooldownSeconds,
      maxOtpPerAccountPerHour: patch.maxOtpPerAccountPerHour ?? existing.maxOtpPerAccountPerHour,
      maxOtpPerIpPerHour: patch.maxOtpPerIpPerHour ?? existing.maxOtpPerIpPerHour,
    };

    validateSecurityPolicyValues(candidate);

    const prevSnapshot: Record<string, unknown> = {};
    const newSnapshot: Record<string, unknown> = {};
    const updateData: Record<string, unknown> = {};

    for (const [key, val] of Object.entries(patch)) {
      if (val !== undefined) {
        updateData[key] = val;
        prevSnapshot[key] = (existing as Record<string, unknown>)[key];
        newSnapshot[key] = val;
      }
    }

    const updated = await securitySettingsRepository.updateGlobalPolicyOptimistic(
      expectedVersion,
      updateData,
      actor.id,
      (newVersion) =>
        new AuditEventBuilder()
          .setEntity('SecuritySettings', existing.id, `GLOBAL Security Policy v${newVersion}`)
          .setAction('SECURITY_SETTINGS_UPDATED')
          .setPreviousValue({ version: existing.version, ...prevSnapshot })
          .setNewValue({ version: newVersion, ...newSnapshot })
          .setReason(reason)
          .setActor(`${actor.userCode} (${actor.id})`, ipAddress)
          .build()
    );

    securityPolicyResolver.invalidateCache();

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      boundaries: POLICY_BOUNDARIES,
    };
  }

  public async getEmailReadiness() {
    const smtp = getSmtpConfigStatus();
    const otpSecret = process.env.OTP_HMAC_SECRET?.trim() || '';

    const recentFailures = await prisma.emailDeliveryLog.findMany({
      where: { status: { in: ['failed', 'unknown'] } },
      orderBy: { attemptedAt: 'desc' },
      take: 10,
      select: {
        id: true,
        recipientEmail: true,
        templateType: true,
        status: true,
        failureCode: true,
        attemptedAt: true,
      },
    });

    return {
      smtpConfigured: smtp.configured,
      missingSmtpKeys: smtp.missingKeys,
      otpHmacConfigured: otpSecret.length >= 32,
      smtpHost: smtp.config?.host || null,
      smtpPort: smtp.config?.port || null,
      smtpSecure: smtp.config?.secure ?? null,
      smtpFromEmail: smtp.config?.fromEmail || null,
      recentFailures: recentFailures.map((f) => ({
        ...f,
        attemptedAt: f.attemptedAt.toISOString(),
      })),
    };
  }

  public async verifySmtpConnection(actor: AuthenticatedUserContext, ipAddress?: string) {
    const smtp = getSmtpConfigStatus();
    if (!smtp.configured || !smtp.config) {
      return {
        verified: false,
        code: 'SMTP_NOT_CONFIGURED',
        missingKeys: smtp.missingKeys,
        checkedAt: new Date().toISOString(),
      };
    }

    const transporter = nodemailer.createTransport({
      host: smtp.config.host,
      port: smtp.config.port,
      secure: smtp.config.secure,
      auth: {
        user: smtp.config.user,
        pass: smtp.config.password,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      tls: { rejectUnauthorized: true },
    });

    let verified = false;
    let code = 'SMTP_VERIFIED';
    try {
      await transporter.verify();
      verified = true;
    } catch {
      verified = false;
      code = 'SMTP_CONNECTION_FAILED';
    }

    await prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('SecuritySettings', 'EMAIL_CONFIG', 'SMTP Configuration Check')
        .setAction('SMTP_CONFIG_VERIFIED')
        .setNewValue({ verified, code, host: smtp.config.host, port: smtp.config.port })
        .setActor(`${actor.userCode} (${actor.id})`, ipAddress)
        .build() as any,
    });

    return {
      verified,
      code,
      checkedAt: new Date().toISOString(),
    };
  }
}

export const securitySettingsService = new SecuritySettingsService();
