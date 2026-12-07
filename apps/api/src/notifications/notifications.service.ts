import { Injectable } from '@nestjs/common';
import {
  DeliveryStatus,
  NotificationChannel,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { EmailAdapter } from '../adapters/email.adapter';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailAdapter: EmailAdapter,
  ) {}

  async dispatch(params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    actionUrl?: string;
    idempotencyKey: string;
    isMandatory?: boolean;
    sendEmail?: boolean;
  }): Promise<{ created: boolean; notificationId: string }> {
    const existing = await this.prisma.notification.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) {
      return { created: false, notificationId: existing.id };
    }

    let notification;
    try {
      notification = await this.prisma.notification.create({
        data: {
          userId: params.userId,
          type: params.type,
          title: params.title,
          body: params.body,
          actionUrl: params.actionUrl ?? null,
          idempotencyKey: params.idempotencyKey,
          isMandatory: params.isMandatory ?? false,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const dup = await this.prisma.notification.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (dup) return { created: false, notificationId: dup.id };
      }
      throw err;
    }

    await this.prisma.notificationDelivery.upsert({
      where: {
        notificationId_channel: {
          notificationId: notification.id,
          channel: NotificationChannel.IN_APP,
        },
      },
      create: {
        notificationId: notification.id,
        channel: NotificationChannel.IN_APP,
        status: DeliveryStatus.DELIVERED,
        providerResponse: 'in_app:stored',
        attemptCount: 1,
        deliveredAt: new Date(),
      },
      update: {},
    });

    if (params.sendEmail !== false) {
      await this.deliverEmailChannel(notification.id, params);
    }

    return { created: true, notificationId: notification.id };
  }

  private async deliverEmailChannel(
    notificationId: string,
    params: {
      userId: string;
      type: NotificationType;
      title: string;
      body: string;
      isMandatory?: boolean;
    },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      include: { notificationPreferences: true },
    });
    if (!user) return;

    const prefs = user.notificationPreferences;
    let shouldSend = true;
    if (!params.isMandatory && prefs) {
      if (
        params.type === NotificationType.NEW_MESSAGE &&
        !prefs.emailMessages
      ) {
        shouldSend = false;
      } else if (
        (params.type === NotificationType.RENT_DUE ||
          params.type === NotificationType.RENT_OVERDUE ||
          params.type === NotificationType.PAYMENT_UPDATED) &&
        !prefs.emailRentReminders
      ) {
        shouldSend = false;
      } else if (
        (params.type === NotificationType.RENTAL_REQUEST_NEW ||
          params.type === NotificationType.RENTAL_REQUEST_STATUS ||
          params.type === NotificationType.INFO_REQUESTED ||
          params.type === NotificationType.BOOKING_CONFIRMED) &&
        !prefs.emailRentalUpdates
      ) {
        shouldSend = false;
      }
    }

    if (!shouldSend) {
      await this.prisma.notificationDelivery.upsert({
        where: {
          notificationId_channel: {
            notificationId,
            channel: NotificationChannel.EMAIL,
          },
        },
        create: {
          notificationId,
          channel: NotificationChannel.EMAIL,
          status: DeliveryStatus.SKIPPED,
          providerResponse: 'user_preference_disabled',
          attemptCount: 0,
        },
        update: {},
      });
      return;
    }

    try {
      const result = await this.emailAdapter.send({
        to: user.email,
        subject: `[NestMate 2.0] ${params.title}`,
        text: params.body,
      });
      await this.prisma.notificationDelivery.upsert({
        where: {
          notificationId_channel: {
            notificationId,
            channel: NotificationChannel.EMAIL,
          },
        },
        create: {
          notificationId,
          channel: NotificationChannel.EMAIL,
          status: DeliveryStatus.DELIVERED,
          providerResponse: result.providerResponse,
          attemptCount: 1,
          deliveredAt: new Date(),
        },
        update: {},
      });
    } catch (error) {
      await this.prisma.notificationDelivery.upsert({
        where: {
          notificationId_channel: {
            notificationId,
            channel: NotificationChannel.EMAIL,
          },
        },
        create: {
          notificationId,
          channel: NotificationChannel.EMAIL,
          status: DeliveryStatus.FAILED,
          providerResponse:
            error instanceof Error ? error.message.slice(0, 280) : 'email_error',
          attemptCount: 1,
        },
        update: {},
      });
    }
  }

  async listForUser(userId: string) {
    const [items, unreadCount, preferences] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { deliveries: true },
      }),
      this.prisma.notification.count({
        where: { userId, readAt: null },
      }),
      this.prisma.notificationPreference.findUnique({
        where: { userId },
      }),
    ]);

    return { items, unreadCount, preferences };
  }

  async markRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) return null;
    if (existing.readAt) return existing;
    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  async updatePreferences(
    userId: string,
    data: {
      emailRentalUpdates?: boolean;
      emailMessages?: boolean;
      emailRentReminders?: boolean;
      inAppMarketingTips?: boolean;
    },
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        emailRentalUpdates: data.emailRentalUpdates ?? true,
        emailMessages: data.emailMessages ?? true,
        emailRentReminders: data.emailRentReminders ?? true,
        inAppMarketingTips: data.inAppMarketingTips ?? true,
      },
      update: data,
    });
  }
}
