export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromEmail: string;
  fromName: string;
  appUrl: string;
}

export interface SmtpConfigValidationResult {
  configured: boolean;
  config?: SmtpConfig;
  missingKeys: string[];
}

export function getSmtpConfigStatus(): SmtpConfigValidationResult {
  const host = process.env.SMTP_HOST?.trim() || '';
  const portRaw = process.env.SMTP_PORT?.trim() || '587';
  const secure = process.env.SMTP_SECURE?.trim() === 'true';
  const user = process.env.SMTP_USER?.trim() || '';
  const password = process.env.SMTP_PASSWORD || '';
  const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || '';
  const fromName = process.env.SMTP_FROM_NAME?.trim() || 'IDSL FLEET Trip Sheet';
  const appUrl = process.env.APP_URL?.trim() || '';

  const missingKeys: string[] = [];
  if (!host) missingKeys.push('SMTP_HOST');
  if (!user) missingKeys.push('SMTP_USER');
  if (!password) missingKeys.push('SMTP_PASSWORD');
  if (!fromEmail) missingKeys.push('SMTP_FROM_EMAIL');

  const port = Number.parseInt(portRaw, 10);
  if (Number.isNaN(port) || port < 1 || port > 65535) {
    missingKeys.push('SMTP_PORT(invalid)');
  }

  if (missingKeys.length > 0) {
    return { configured: false, missingKeys };
  }

  return {
    configured: true,
    missingKeys: [],
    config: {
      host,
      port,
      secure,
      user,
      password,
      fromEmail,
      fromName,
      appUrl,
    },
  };
}
