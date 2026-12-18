export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAccountActivationEmail(params: {
  fullName: string;
  userCode: string;
  otp: string;
  validityMinutes: number;
  appUrl?: string;
}): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(params.fullName);
  const safeCode = escapeHtml(params.userCode);
  const safeOtp = escapeHtml(params.otp);
  const appLine = params.appUrl
    ? `Application URL: ${params.appUrl}\n`
    : '';
  const appHtml = params.appUrl
    ? `<p style="margin:12px 0;font-size:13px;color:#374151;">Application URL: <a href="${escapeHtml(params.appUrl)}">${escapeHtml(params.appUrl)}</a></p>`
    : '';

  const subject = `Account Activation — User ID ${params.userCode} (Apex Fleet Trip Sheet)`;

  const text = [
    `Hello ${params.fullName},`,
    '',
    'An account has been created for you in the Apex Fleet Trip Sheet Management System.',
    '',
    `User ID: ${params.userCode}`,
    `Activation OTP: ${params.otp}`,
    `Valid for: ${params.validityMinutes} minutes`,
    '',
    'Instructions:',
    '1. Open the Trip Sheet login page and select "Activate Account".',
    '2. Enter your User ID, the 6-digit Activation OTP above, and choose your password.',
    appLine,
    'Security Warning: Never share this OTP with anyone. Support will never ask for your OTP or password.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e5e7eb;border-radius:10px;background:#ffffff;color:#1f2937;">
      <h2 style="margin:0 0 12px;color:#047857;font-size:18px;">Apex Fleet — Account Activation</h2>
      <p style="margin:0 0 12px;font-size:14px;">Hello <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;font-size:14px;">Your Trip Sheet user account is ready for first-time activation.</p>
      <div style="padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:16px;">
        <p style="margin:0 0 6px;font-size:13px;"><strong>User ID:</strong> <span style="font-family:monospace;font-size:15px;">${safeCode}</span></p>
        <p style="margin:0 0 6px;font-size:13px;"><strong>Activation OTP:</strong> <span style="font-family:monospace;font-size:18px;letter-spacing:2px;color:#047857;font-weight:bold;">${safeOtp}</span></p>
        <p style="margin:0;font-size:12px;color:#6b7280;">Expires in ${params.validityMinutes} minutes.</p>
      </div>
      <p style="margin:0 0 8px;font-size:13px;">Open the Trip Sheet login page, choose <strong>Activate Account</strong>, and enter your User ID, OTP, and a new password.</p>
      ${appHtml}
      <p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#b91c1c;">
        Security Warning: Do not share this OTP with anyone.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

export function renderPasswordRecoveryEmail(params: {
  fullName: string;
  userCode: string;
  otp: string;
  validityMinutes: number;
  appUrl?: string;
}): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(params.fullName);
  const safeCode = escapeHtml(params.userCode);
  const safeOtp = escapeHtml(params.otp);
  const appLine = params.appUrl
    ? `Application URL: ${params.appUrl}\n`
    : '';
  const appHtml = params.appUrl
    ? `<p style="margin:12px 0;font-size:13px;color:#374151;">Application URL: <a href="${escapeHtml(params.appUrl)}">${escapeHtml(params.appUrl)}</a></p>`
    : '';

  const subject = `Password Recovery OTP — User ID ${params.userCode} (Apex Fleet Trip Sheet)`;

  const text = [
    `Hello ${params.fullName},`,
    '',
    'A password recovery request was received for your Trip Sheet account.',
    '',
    `User ID: ${params.userCode}`,
    `Recovery OTP: ${params.otp}`,
    `Valid for: ${params.validityMinutes} minutes`,
    '',
    'Instructions:',
    '1. Open the password reset screen.',
    '2. Enter your User ID, the 6-digit Recovery OTP above, and your new password.',
    appLine,
    'If you did not request this, you can ignore this email. Never share this OTP with anyone.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e5e7eb;border-radius:10px;background:#ffffff;color:#1f2937;">
      <h2 style="margin:0 0 12px;color:#047857;font-size:18px;">Apex Fleet — Password Recovery</h2>
      <p style="margin:0 0 12px;font-size:14px;">Hello <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;font-size:14px;">Use the OTP below to reset the password for User ID <strong style="font-family:monospace;">${safeCode}</strong>.</p>
      <div style="padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:16px;">
        <p style="margin:0 0 6px;font-size:13px;"><strong>User ID:</strong> <span style="font-family:monospace;font-size:15px;">${safeCode}</span></p>
        <p style="margin:0 0 6px;font-size:13px;"><strong>Recovery OTP:</strong> <span style="font-family:monospace;font-size:18px;letter-spacing:2px;color:#047857;font-weight:bold;">${safeOtp}</span></p>
        <p style="margin:0;font-size:12px;color:#6b7280;">Expires in ${params.validityMinutes} minutes.</p>
      </div>
      ${appHtml}
      <p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font-size:12px;color:#b91c1c;">
        Security Warning: Do not share this OTP with anyone. If you did not request a password reset, contact your administrator.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}
