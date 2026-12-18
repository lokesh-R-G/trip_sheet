import nodemailer from 'nodemailer';
import { getSmtpConfigStatus } from './email.config.js';
import { EmailMessagePayload, EmailTransport, TransportSendResult } from './email.types.js';

function sanitizeSmtpError(err: unknown): string {
  const anyErr = err as { code?: string; responseCode?: number; message?: string } | undefined;
  const code = anyErr?.code || '';
  const msg = (anyErr?.message || '').toLowerCase();

  if (code === 'EAUTH' || anyErr?.responseCode === 535 || msg.includes('auth')) {
    return 'SMTP_AUTH_FAILED';
  }
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT' || msg.includes('timeout')) {
    return 'SMTP_TIMEOUT';
  }
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ECONNRESET') {
    return 'SMTP_CONNECTION_FAILED';
  }
  return 'SMTP_DELIVERY_FAILED';
}

export class NodemailerSmtpTransport implements EmailTransport {
  public async sendMail(message: EmailMessagePayload): Promise<TransportSendResult> {
    const status = getSmtpConfigStatus();
    if (!status.configured || !status.config) {
      return {
        accepted: false,
        providerMessageId: null,
        failureCode: 'SMTP_NOT_CONFIGURED',
      };
    }

    const cfg = status.config;
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.password,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: {
        rejectUnauthorized: true,
      },
    });

    try {
      const info = await transporter.sendMail({
        from: `"${message.fromName}" <${message.fromEmail}>`,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });

      return {
        accepted: true,
        providerMessageId: info.messageId || null,
        failureCode: null,
      };
    } catch (err) {
      return {
        accepted: false,
        providerMessageId: null,
        failureCode: sanitizeSmtpError(err),
      };
    }
  }
}

export const defaultSmtpTransport = new NodemailerSmtpTransport();
