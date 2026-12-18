import { prisma } from '../../shared/database/prisma.js';
import { EmailDeliveryStatus, EmailTemplateType } from './email.types.js';

export class EmailRepository {
  public async createPendingLog(data: {
    userId: string;
    challengeId?: string | null;
    recipientEmail: string;
    templateType: EmailTemplateType;
  }) {
    return prisma.emailDeliveryLog.create({
      data: {
        userId: data.userId,
        challengeId: data.challengeId ?? null,
        recipientEmail: data.recipientEmail,
        templateType: data.templateType,
        status: 'pending',
        attemptCount: 1,
        attemptedAt: new Date(),
      },
    });
  }

  public async updateDeliveryOutcome(
    logId: string,
    outcome: {
      status: EmailDeliveryStatus;
      providerMessageId?: string | null;
      failureCode?: string | null;
      failedAt?: Date | null;
    }
  ) {
    return prisma.emailDeliveryLog.update({
      where: { id: logId },
      data: {
        status: outcome.status,
        providerMessageId: outcome.providerMessageId ?? null,
        failureCode: outcome.failureCode ?? null,
        failedAt: outcome.failedAt ?? null,
      },
    });
  }

  public async findLatestActivationByUserIds(userIds: string[]) {
    if (userIds.length === 0) return new Map<string, any>();

    const logs = await prisma.emailDeliveryLog.findMany({
      where: {
        userId: { in: userIds },
        templateType: 'account_activation',
      },
      orderBy: { attemptedAt: 'desc' },
      select: {
        id: true,
        userId: true,
        status: true,
        failureCode: true,
        attemptedAt: true,
        failedAt: true,
      },
    });

    const map = new Map<string, any>();
    for (const log of logs) {
      if (!map.has(log.userId)) {
        map.set(log.userId, log);
      }
    }
    return map;
  }
}

export const emailRepository = new EmailRepository();
