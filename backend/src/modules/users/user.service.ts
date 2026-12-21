import {
  ConflictError,
  DomainValidationError,
  NotFoundError,
} from '../../shared/errors/index.js';
import { AuthenticatedUserContext } from '../sessions/session.types.js';
import { AuditEventBuilder } from '../audit/audit-event.builder.js';
import { emailRepository } from '../email/email.repository.js';
import { emailService } from '../email/email.service.js';
import { otpService } from '../otp/otp.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import {
  ChangeUserStatusDTO,
  CreateUserDTO,
  ListUsersQueryDTO,
  UpdateUserDTO,
  UserResponseDTO,
  UserStatus,
} from './user.dto.js';
import { userRepository, UserRepository, UserWithDriver } from './user.repository.js';

function formatAuthenticatedActor(actor: AuthenticatedUserContext): string {
  return `${actor.userCode} (${actor.id})`;
}

function toSafeUserDTO(
  user: UserWithDriver,
  latestEmail?: { status: string; attemptedAt: Date | string; failureCode: string | null } | null
): UserResponseDTO {
  return {
    id: user.id,
    userCode: user.userCode,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    driverId: user.driverId,
    driver: user.driver
      ? {
          id: user.driver.id,
          driverNumber: user.driver.driverNumber,
          fullName: user.driver.fullName,
          status: user.driver.status,
        }
      : null,
    status: user.status as UserStatus,
    isActivated: user.isActivated,
    activatedAt: user.activatedAt ? user.activatedAt.toISOString() : null,
    isBootstrapAdmin: user.isBootstrapAdmin,
    createdByUserId: user.createdByUserId,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    latestActivationEmail: latestEmail
      ? {
          status: latestEmail.status,
          attemptedAt:
            typeof latestEmail.attemptedAt === 'string'
              ? latestEmail.attemptedAt
              : latestEmail.attemptedAt.toISOString(),
          failureCode: latestEmail.failureCode ?? null,
        }
      : null,
  };
}

export class UserService {
  constructor(private readonly repo: UserRepository = userRepository) {}

  public async listUsers(query: ListUsersQueryDTO): Promise<{
    users: UserResponseDTO[];
    total: number;
    page: number;
    limit: number;
  }> {
    const { users, total } = await this.repo.findMany(query);
    const emailMap = await emailRepository.findLatestActivationByUserIds(users.map((u) => u.id));
    return {
      users: users.map((u) => toSafeUserDTO(u, emailMap.get(u.id) || null)),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  public async getUserById(id: string): Promise<UserResponseDTO> {
    const user = await this.repo.findById(id);
    if (!user) {
      throw new NotFoundError('User', id);
    }
    const emailMap = await emailRepository.findLatestActivationByUserIds([user.id]);
    return toSafeUserDTO(user, emailMap.get(user.id) || null);
  }

  public async createUser(
    data: CreateUserDTO,
    actor: AuthenticatedUserContext,
    ipAddress?: string
  ): Promise<UserResponseDTO> {
    if (data.userCode === '0001') {
      throw new DomainValidationError('User ID "0001" is reserved for the bootstrap super administrator.');
    }

    const existingByCode = await this.repo.findByUserCode(data.userCode);
    if (existingByCode) {
      throw new ConflictError('A user with this User ID already exists.');
    }

    const driverId = data.driverId ?? null;
    if (driverId) {
      const driver = await this.repo.findDriverById(driverId);
      if (!driver) {
        throw new NotFoundError('Driver', driverId);
      }
      const existingDriverLink = await this.repo.findByDriverId(driverId);
      if (existingDriverLink) {
        throw new ConflictError('This driver is already linked to another user account.');
      }
    }

    const created = await this.repo.createWithCredentialAndAudit(
      {
        userCode: data.userCode,
        fullName: data.fullName,
        email: data.email,
        phone: data.phone ?? null,
        driverId,
        createdByUserId: actor.id,
      },
      (u) =>
        new AuditEventBuilder()
          .setEntity('User', u.id, `${u.userCode} - ${u.fullName}`)
          .setAction('USER_CREATED')
          .setNewValue({
            userCode: u.userCode,
            fullName: u.fullName,
            email: u.email,
            phone: u.phone,
            driverId: u.driverId,
            status: u.status,
            isActivated: u.isActivated,
          })
          .setActor(formatAuthenticatedActor(actor), ipAddress)
          .build()
    );

    // Issue activation OTP & attempt SMTP delivery OUTSIDE user-creation transaction
    let emailOutcome: { status: string; attemptedAt: string; failureCode: string | null } | null = null;
    try {
      const issued = await otpService.issueChallenge({
        userId: created.id,
        purpose: 'account_activation',
        email: created.email,
        requestIp: ipAddress ?? null,
        bypassCooldown: true,
      });

      const delivery = await emailService.sendActivationOtpEmail({
        userId: created.id,
        challengeId: issued.challengeId,
        recipientEmail: created.email,
        fullName: created.fullName,
        userCode: created.userCode,
        otp: issued.otp,
        validityMinutes: issued.validityMinutes,
      });

      emailOutcome = {
        status: delivery.status,
        attemptedAt: delivery.attemptedAt,
        failureCode: delivery.failureCode,
      };
    } catch (err: any) {
      emailOutcome = {
        status: 'failed',
        attemptedAt: new Date().toISOString(),
        failureCode: err?.code || 'ACTIVATION_DISPATCH_FAILED',
      };
    }

    return toSafeUserDTO(created, emailOutcome);
  }

  public async updateUser(
    id: string,
    updates: UpdateUserDTO,
    actor: AuthenticatedUserContext,
    ipAddress?: string
  ): Promise<UserResponseDTO> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('User', id);
    }

    if (existing.isBootstrapAdmin && updates.driverId !== undefined && updates.driverId !== null) {
      throw new DomainValidationError(
        'Bootstrap administrator (0001) cannot be linked to a driver record.'
      );
    }

    if (updates.driverId !== undefined && updates.driverId !== null && updates.driverId !== existing.driverId) {
      const driver = await this.repo.findDriverById(updates.driverId);
      if (!driver) {
        throw new NotFoundError('Driver', updates.driverId);
      }
      const existingLink = await this.repo.findByDriverId(updates.driverId);
      if (existingLink && existingLink.id !== id) {
        throw new ConflictError('This driver is already linked to another user account.');
      }
    }

    const driverChanged =
      updates.driverId !== undefined && updates.driverId !== existing.driverId;
    const emailChanged =
      updates.email !== undefined &&
      updates.email.toLowerCase() !== existing.email.toLowerCase();

    const updated = await this.repo.updateWithAudit(
      id,
      {
        fullName: updates.fullName,
        email: updates.email,
        phone: updates.phone,
        driverId: updates.driverId,
      },
      (u) =>
        new AuditEventBuilder()
          .setEntity('User', u.id, `${u.userCode} - ${u.fullName}`)
          .setAction(
            driverChanged
              ? 'USER_PROFILE_AND_DRIVER_UPDATED'
              : emailChanged
                ? 'USER_EMAIL_UPDATED'
                : 'USER_PROFILE_UPDATED'
          )
          .setPreviousValue({
            fullName: existing.fullName,
            email: existing.email,
            phone: existing.phone,
            driverId: existing.driverId,
          })
          .setNewValue({
            fullName: u.fullName,
            email: u.email,
            phone: u.phone,
            driverId: u.driverId,
            invalidatedPendingOtps: emailChanged,
          })
          .setActor(formatAuthenticatedActor(actor), ipAddress)
          .build(),
      emailChanged
    );

    const emailMap = await emailRepository.findLatestActivationByUserIds([updated.id]);
    return toSafeUserDTO(updated, emailMap.get(updated.id) || null);
  }

  public async changeUserStatus(
    id: string,
    data: ChangeUserStatusDTO,
    actor: AuthenticatedUserContext,
    ipAddress?: string
  ): Promise<UserResponseDTO> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('User', id);
    }

    if (existing.isBootstrapAdmin && data.status !== 'active') {
      throw new DomainValidationError(
        'Bootstrap administrator (0001) cannot be deactivated or suspended.'
      );
    }

    // Prevent activation bypass via generic status endpoint
    if (!existing.isActivated && data.status === 'active') {
      throw new DomainValidationError(
        'Cannot set status to active before the user completes OTP activation and password setup.'
      );
    }

    if (existing.isActivated && data.status === 'pending_activation') {
      throw new DomainValidationError(
        'An activated user cannot revert to pending_activation.'
      );
    }

    const shouldRevokeSessions = data.status === 'inactive' || data.status === 'suspended';

    const updated = await this.repo.updateStatusWithAudit(
      id,
      data.status,
      (u) =>
        new AuditEventBuilder()
          .setEntity('User', u.id, `${u.userCode} - ${u.fullName}`)
          .setAction('USER_STATUS_CHANGED')
          .setPreviousValue({ status: existing.status, isActivated: existing.isActivated })
          .setNewValue({ status: u.status, isActivated: u.isActivated })
          .setReason(data.reason)
          .setActor(formatAuthenticatedActor(actor), ipAddress)
          .build(),
      shouldRevokeSessions
    );

    authorizationService.invalidateUser(id);

    return toSafeUserDTO(updated);
  }

  public async resendActivation(
    id: string,
    actor: AuthenticatedUserContext,
    ipAddress?: string
  ): Promise<UserResponseDTO> {
    const user = await this.repo.findById(id);
    if (!user) {
      throw new NotFoundError('User', id);
    }

    if (user.isBootstrapAdmin || user.status !== 'pending_activation' || user.isActivated) {
      throw new DomainValidationError(
        'User is not eligible for activation email resend.'
      );
    }

    const issued = await otpService.issueChallenge({
      userId: user.id,
      purpose: 'account_activation',
      email: user.email,
      requestIp: ipAddress ?? null,
    });

    const delivery = await emailService.sendActivationOtpEmail({
      userId: user.id,
      challengeId: issued.challengeId,
      recipientEmail: user.email,
      fullName: user.fullName,
      userCode: user.userCode,
      otp: issued.otp,
      validityMinutes: issued.validityMinutes,
    });

    await (await import('../../shared/database/prisma.js')).prisma.auditLog.create({
      data: new AuditEventBuilder()
        .setEntity('User', user.id, `${user.userCode} - ${user.fullName}`)
        .setAction('USER_ACTIVATION_RESENT')
        .setNewValue({
          challengeId: issued.challengeId,
          recipientEmail: user.email,
          deliveryStatus: delivery.status,
          failureCode: delivery.failureCode,
        })
        .setActor(formatAuthenticatedActor(actor), ipAddress)
        .build() as any,
    });

    return toSafeUserDTO(user, {
      status: delivery.status,
      attemptedAt: delivery.attemptedAt,
      failureCode: delivery.failureCode,
    });
  }
}

export const userService = new UserService();
