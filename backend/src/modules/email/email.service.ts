import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { prisma } from '../../shared/database/prisma.js';
import { getSmtpConfigStatus } from './email.config.js';
import { emailRepository, EmailRepository } from './email.repository.js';
import {
  renderAccountActivationEmail,
  renderPasswordRecoveryEmail,
} from './email.templates.js';
import {
  EmailDeliveryOutcome,
  EmailTemplateType,
  EmailTransport,
} from './email.types.js';
import { defaultSmtpTransport } from './smtp.transport.js';

export class EmailService {
  private transport: EmailTransport = defaultSmtpTransport;

  constructor(private readonly repo: EmailRepository = emailRepository) { }

  /**
   * Allows automated tests to inject an isolated test transport
   * without touching real SMTP servers.
   */
  public setTransport(transport: EmailTransport): void {
    this.transport = transport;
  }

  public resetTransport(): void {
    this.transport = defaultSmtpTransport;
  }

  public async sendActivationOtpEmail(params: {
    userId: string;
    challengeId: string;
    recipientEmail: string;
    fullName: string;
    userCode: string;
    otp: string;
    validityMinutes: number;
  }): Promise<EmailDeliveryOutcome> {
    const smtpStatus = getSmtpConfigStatus();
    const rendered = renderAccountActivationEmail({
      fullName: params.fullName,
      userCode: params.userCode,
      otp: params.otp,
      validityMinutes: params.validityMinutes,
      appUrl: smtpStatus.config?.appUrl,
    });

    return this.dispatchAndTrack({
      userId: params.userId,
      challengeId: params.challengeId,
      recipientEmail: params.recipientEmail,
      userCode: params.userCode,
      fullName: params.fullName,
      templateType: 'account_activation',
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      fromEmail: smtpStatus.config?.fromEmail || 'noreply@tripsheet.local',
      fromName: smtpStatus.config?.fromName || 'IDSL FLEET Trip Sheet',
    });
  }

  public async sendPasswordRecoveryOtpEmail(params: {
    userId: string;
    challengeId: string;
    recipientEmail: string;
    fullName: string;
    userCode: string;
    otp: string;
    validityMinutes: number;
  }): Promise<EmailDeliveryOutcome> {
    const smtpStatus = getSmtpConfigStatus();
    const rendered = renderPasswordRecoveryEmail({
      fullName: params.fullName,
      userCode: params.userCode,
      otp: params.otp,
      validityMinutes: params.validityMinutes,
      appUrl: smtpStatus.config?.appUrl,
    });

    return this.dispatchAndTrack({
      userId: params.userId,
      challengeId: params.challengeId,
      recipientEmail: params.recipientEmail,
      userCode: params.userCode,
      fullName: params.fullName,
      templateType: 'password_recovery',
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      fromEmail: smtpStatus.config?.fromEmail || 'noreply@tripsheet.local',
      fromName: smtpStatus.config?.fromName || 'IDSL FLEET Trip Sheet',
    });
  }

  private async dispatchAndTrack(params: {
    userId: string;
    challengeId: string;
    recipientEmail: string;
    userCode: string;
    fullName: string;
    templateType: EmailTemplateType;
    subject: string;
    text: string;
    html: string;
    fromEmail: string;
    fromName: string;
  }): Promise<EmailDeliveryOutcome> {
    const log = await this.repo.createPendingLog({
      userId: params.userId,
      challengeId: params.challengeId,
      recipientEmail: params.recipientEmail,
      templateType: params.templateType,
    });

    let sendResult;
    try {
      sendResult = await this.transport.sendMail({
        to: params.recipientEmail,
        fromEmail: params.fromEmail,
        fromName: params.fromName,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
    } catch {
      sendResult = {
        accepted: false,
        providerMessageId: null,
        failureCode: 'SMTP_UNKNOWN_ERROR',
      };
    }

    const now = new Date();
    const nextStatus = sendResult.accepted ? 'accepted_by_smtp' : 'failed';

    try {
      await this.repo.updateDeliveryOutcome(log.id, {
        status: nextStatus,
        providerMessageId: sendResult.providerMessageId ?? null,
        failureCode: sendResult.failureCode ?? null,
        failedAt: sendResult.accepted ? null : now,
      });

      const auditData = new AuditEventBuilder()
        .setEntity('User', params.userId, `${params.userCode} - ${params.fullName}`)
        .setAction(
          sendResult.accepted ? 'EMAIL_ACCEPTED_BY_SMTP' : 'EMAIL_DELIVERY_FAILED'
        )
        .setNewValue({
          deliveryLogId: log.id,
          challengeId: params.challengeId,
          templateType: params.templateType,
          recipientEmail: params.recipientEmail,
          status: nextStatus,
          failureCode: sendResult.failureCode ?? null,
        })
        .setActor('SYSTEM_EMAIL')
        .build();

      await prisma.auditLog.create({ data: auditData as any });
    } catch {
      // SMTP may have accepted the message even if DB outcome recording failed
      return {
        logId: log.id,
        status: sendResult.accepted ? 'unknown' : 'failed',
        providerMessageId: sendResult.providerMessageId ?? null,
        failureCode: sendResult.failureCode ?? 'OUTCOME_PERSISTENCE_FAILED',
        attemptedAt: log.attemptedAt.toISOString(),
      };
    }

    return {
      logId: log.id,
      status: nextStatus,
      providerMessageId: sendResult.providerMessageId ?? null,
      failureCode: sendResult.failureCode ?? null,
      attemptedAt: log.attemptedAt.toISOString(),
    };
  }
}

export const emailService = new EmailService();
