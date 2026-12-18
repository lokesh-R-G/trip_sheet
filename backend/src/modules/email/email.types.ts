export type EmailTemplateType = 'account_activation' | 'password_recovery';

export type EmailDeliveryStatus =
  | 'pending'
  | 'accepted_by_smtp'
  | 'failed'
  | 'unknown';

export interface EmailMessagePayload {
  to: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  text: string;
  html: string;
}

export interface TransportSendResult {
  accepted: boolean;
  providerMessageId?: string | null;
  failureCode?: string | null;
}

export interface EmailTransport {
  sendMail(message: EmailMessagePayload): Promise<TransportSendResult>;
}

export interface EmailDeliveryOutcome {
  logId: string;
  status: EmailDeliveryStatus;
  providerMessageId: string | null;
  failureCode: string | null;
  attemptedAt: string;
}
