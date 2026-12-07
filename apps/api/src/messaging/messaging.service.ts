import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, PropertyStatus, UserRole } from '@prisma/client';
import { RateLimitService } from '../common/rate-limit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly notifications: NotificationsService,
  ) {}

  async listConversations(userId: string) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId },
      include: {
        conversation: {
          include: {
            property: {
              select: { id: true, title: true, locality: true, ownerId: true },
            },
            members: {
              include: {
                user: {
                  select: { id: true, fullName: true, role: true },
                },
              },
            },
            messages: {
              where: { isHidden: false },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { conversation: { updatedAt: 'desc' } },
    });

    return memberships.map((m) => {
      const conv = m.conversation;
      const lastMsg = conv.messages[0] ?? null;
      const unread =
        lastMsg &&
        lastMsg.senderId !== userId &&
        (!m.lastReadAt || lastMsg.createdAt > m.lastReadAt);

      return {
        id: conv.id,
        property: conv.property,
        rentalRequestId: conv.rentalRequestId,
        isBlocked: m.isBlocked,
        unread: Boolean(unread),
        participants: conv.members.map((mem) => ({
          userId: mem.user.id,
          fullName: mem.user.fullName,
          role: mem.user.role,
        })),
        lastMessage: lastMsg,
        updatedAt: conv.updatedAt,
      };
    });
  }

  async startOrGetConversation(
    userId: string,
    role: UserRole,
    propertyId: string,
    rentalRequestId?: string,
  ) {
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
    });
    if (!property || property.archivedAt) {
      throw new NotFoundException('Property not found');
    }
    if (property.isDemo) {
      throw new ForbiddenException(
        'Sample demo listings do not support live owner messaging',
      );
    }
    if (property.status !== PropertyStatus.APPROVED && property.ownerId !== userId) {
      throw new ForbiddenException('Listing is not approved for messaging');
    }
    if (role !== UserRole.STUDENT && role !== UserRole.OWNER) {
      throw new ForbiddenException('Only students and owners can initiate rental chats');
    }

    let studentId = userId;
    const ownerId = property.ownerId;
    if (userId === ownerId) {
      if (!rentalRequestId) {
        throw new BadRequestException('Owners must specify a rentalRequestId to message an applicant');
      }
      const req = await this.prisma.rentalRequest.findFirst({
        where: { id: rentalRequestId, propertyId },
      });
      if (!req) throw new NotFoundException('Rental request not found');
      studentId = req.studentId;
    }

    const existing = await this.prisma.conversation.findFirst({
      where: {
        propertyId,
        AND: [
          { members: { some: { userId: studentId } } },
          { members: { some: { userId: ownerId } } },
        ],
      },
      include: {
        members: { include: { user: { select: { id: true, fullName: true, role: true } } } },
        property: { select: { id: true, title: true, locality: true } },
      },
    });
    if (existing) return existing;

    return this.prisma.conversation.create({
      data: {
        propertyId,
        rentalRequestId: rentalRequestId ?? null,
        members: {
          create: [{ userId: studentId }, { userId: ownerId }],
        },
      },
      include: {
        members: { include: { user: { select: { id: true, fullName: true, role: true } } } },
        property: { select: { id: true, title: true, locality: true } },
      },
    });
  }

  async getMessages(userId: string, conversationId: string) {
    await this.assertMember(userId, conversationId);
    return this.prisma.message.findMany({
      where: { conversationId, isHidden: false },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: { select: { id: true, fullName: true, role: true } },
      },
    });
  }

  async sendMessage(userId: string, conversationId: string, body: string) {
    this.rateLimit.consume(`msg:${userId}`, 40, 60 * 1000);
    const { conversation } = await this.assertMember(userId, conversationId);

    const anyBlocked = conversation.members.some((m) => m.isBlocked);
    if (anyBlocked) {
      throw new ForbiddenException('Messaging is blocked in this conversation');
    }

    const msg = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId,
          senderId: userId,
          body,
        },
        include: {
          sender: { select: { id: true, fullName: true, role: true } },
        },
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
      await tx.conversationMember.updateMany({
        where: { conversationId, userId },
        data: { lastReadAt: new Date() },
      });
      return created;
    });

    const recipient = conversation.members.find((m) => m.userId !== userId);
    if (recipient) {
      await this.notifications.dispatch({
        userId: recipient.userId,
        type: NotificationType.NEW_MESSAGE,
        title: `New message from ${msg.sender.fullName}`,
        body: body.slice(0, 140),
        actionUrl: `/messages`,
        idempotencyKey: `msg:${msg.id}`,
      });
    }

    return {
      message: msg,
      memberIds: conversation.members.map((m) => m.userId),
    };
  }

  async markConversationRead(userId: string, conversationId: string) {
    await this.assertMember(userId, conversationId);
    await this.prisma.conversationMember.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt: new Date() },
    });
    return { ok: true };
  }

  async toggleBlock(userId: string, conversationId: string, blocked: boolean) {
    await this.assertMember(userId, conversationId);
    await this.prisma.conversationMember.updateMany({
      where: { conversationId, userId },
      data: { isBlocked: blocked },
    });
    return { ok: true, isBlocked: blocked };
  }

  async reportMessage(userId: string, messageId: string, reason: string) {
    const msg = await this.prisma.message.findUnique({
      where: { id: messageId },
    });
    if (!msg) throw new NotFoundException('Message not found');
    await this.assertMember(userId, msg.conversationId);

    return this.prisma.messageReport.create({
      data: {
        messageId,
        reporterId: userId,
        reason,
      },
    });
  }

  async assertMember(userId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { members: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    const membership = conversation.members.find((m) => m.userId === userId);
    if (!membership) {
      throw new ForbiddenException('You are not a member of this conversation');
    }
    return { conversation, membership };
  }
}
