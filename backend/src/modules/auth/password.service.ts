import bcrypt from 'bcryptjs';
import { DomainValidationError } from '../../shared/errors/index.js';

export const BCRYPT_COST_FACTOR = 12;

/**
 * Valid cost-12 bcrypt hash used for constant-time mitigation
 * when a login attempt targets a nonexistent User ID.
 */
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6v7kS3l4xV0l8a7b9c0d1e2f3g4h5i6';

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  'password12345',
  '123456789012',
  '1234567890123',
  'qwertyuiop12',
  'admin@123456',
  'administrator',
  'superadmin12',
  'welcome12345',
  'letmein12345',
  'tripsheet123',
  'tripsheet@123',
  'changeme1234',
]);

export class PasswordService {
  public assertWithinBcryptLimit(password: string): void {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new DomainValidationError('Password must not exceed 72 UTF-8 bytes.');
    }
  }

  public validateNewPasswordPolicy(
    newPassword: string,
    userCode?: string,
    options: { minLength?: number; rejectCommonPasswords?: boolean } = {}
  ): void {
    const minLength = options.minLength ?? 12;
    const rejectCommon = options.rejectCommonPasswords ?? true;

    if (newPassword.length < minLength) {
      throw new DomainValidationError(
        `New password must be at least ${minLength} characters long.`
      );
    }
    this.assertWithinBcryptLimit(newPassword);

    const lower = newPassword.toLowerCase();
    if (rejectCommon && COMMON_WEAK_PASSWORDS.has(lower)) {
      throw new DomainValidationError(
        'Selected password is too common. Please choose a stronger password or passphrase.'
      );
    }

    if (userCode && lower.includes(userCode.toLowerCase()) && newPassword.length < Math.max(16, minLength + 4)) {
      throw new DomainValidationError(
        'New password must not contain your User ID unless using a longer passphrase.'
      );
    }
  }

  public async verifyPassword(plaintext: string, hash: string): Promise<boolean> {
    if (Buffer.byteLength(plaintext, 'utf8') > 72) {
      return false;
    }
    return bcrypt.compare(plaintext, hash);
  }

  public async performDummyVerify(plaintext: string): Promise<void> {
    if (Buffer.byteLength(plaintext, 'utf8') <= 72) {
      await bcrypt.compare(plaintext, DUMMY_BCRYPT_HASH);
    }
  }

  public async hashPassword(plaintext: string): Promise<string> {
    this.assertWithinBcryptLimit(plaintext);
    return bcrypt.hash(plaintext, BCRYPT_COST_FACTOR);
  }
}

export const passwordService = new PasswordService();
