import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  BookingStatus,
  ComplaintStatus,
  NotificationType,
  Prisma,
  PropertyStatus,
  ReviewStatus,
  TenancyStatus,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async getAnalytics() {
    const [
      studentsCount,
      ownersCount,
      pendingOwnerVerifications,
      pendingListings,
      approvedRealListings,
      demoListingsCount,
      confirmedBookingsCount,
      activeTenanciesCount,
      openComplaintsCount,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.STUDENT } }),
      this.prisma.user.count({ where: { role: UserRole.OWNER } }),
      this.prisma.ownerVerification.count({
        where: { status: VerificationStatus.PENDING_REVIEW },
      }),
      this.prisma.property.count({
        where: { status: PropertyStatus.PENDING_REVIEW, isDemo: false },
      }),
      this.prisma.property.count({
        where: { status: PropertyStatus.APPROVED, isDemo: false, archivedAt: null },
      }),
      this.prisma.property.count({
        where: { isDemo: true, archivedAt: null },
      }),
      this.prisma.booking.count({
        where: { status: BookingStatus.CONFIRMED, property: { isDemo: false } },
      }),
      this.prisma.tenancy.count({
        where: { status: TenancyStatus.ACTIVE, property: { isDemo: false } },
      }),
      this.prisma.complaint.count({
        where: {
          status: {
            in: [
              ComplaintStatus.SUBMITTED,
              ComplaintStatus.UNDER_REVIEW,
              ComplaintStatus.ACTION_REQUIRED,
            ],
          },
        },
      }),
    ]);

    return {
      studentsCount,
      ownersCount,
      pendingOwnerVerifications,
      pendingListings,
      approvedRealListings,
      demoListingsCount,
      confirmedBookingsCount,
      activeTenanciesCount,
      openComplaintsCount,
    };
  }

  async listOwnerVerifications() {
    return this.prisma.ownerVerification.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            phone: true,
            fullName: true,
            emailVerifiedAt: true,
            phoneVerifiedAt: true,
            ownerProfile: true,
            verificationDocuments: {
              select: {
                id: true,
                documentType: true,
                originalName: true,
                mimeType: true,
                sizeBytes: true,
                createdAt: true,
              },
            },
          },
        },
        events: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async decideOwnerVerification(
    adminId: string,
    verificationId: string,
    input: {
      decision: 'VERIFIED' | 'CHANGES_REQUESTED' | 'REJECTED';
      reason: string;
    },
  ) {
    const verif = await this.prisma.ownerVerification.findUnique({
      where: { id: verificationId },
    });
    if (!verif) throw new NotFoundException('Owner verification record not found');

    const nextStatus = input.decision as VerificationStatus;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerVerification.update({
        where: { id: verificationId },
        data: {
          status: nextStatus,
          reviewerId: adminId,
          reviewedAt: now,
          decisionReason: input.reason,
        },
      });

      await tx.ownerProfile.update({
        where: { userId: verif.ownerId },
        data: {
          verificationStatus: nextStatus,
          verifiedAt: nextStatus === VerificationStatus.VERIFIED ? now : null,
        },
      });

      await tx.verificationEvent.create({
        data: {
          ownerVerificationId: verificationId,
          actorId: adminId,
          previousStatus: verif.status,
          newStatus: nextStatus,
          note: input.reason,
        },
      });

      await this.audit.log(
        {
          actorId: adminId,
          action: 'OWNER_VERIFICATION_DECIDED',
          entityType: 'OwnerVerification',
          entityId: verificationId,
          metadata: { decision: nextStatus, reason: input.reason },
        },
        tx,
      );

      return next;
    });

    await this.notifications.dispatch({
      userId: verif.ownerId,
      type: NotificationType.VERIFICATION_RESULT,
      title: `Owner verification ${nextStatus.toLowerCase().replace('_', ' ')}`,
      body: input.reason,
      actionUrl: '/owner/profile',
      idempotencyKey: `owner-verif-decision:${verificationId}:${nextStatus}`,
    });

    return updated;
  }

  async listListingsForModeration(status?: PropertyStatus) {
    return this.prisma.property.findMany({
      where: {
        isDemo: false,
        ...(status ? { status } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            ownerProfile: { select: { verificationStatus: true } },
            verificationDocuments: {
              select: {
                id: true,
                documentType: true,
                originalName: true,
                mimeType: true,
                propertyId: true,
              },
            },
          },
        },
        rooms: { where: { archivedAt: null } },
        images: true,
        verifications: { orderBy: { createdAt: 'desc' }, take: 3 },
      },
    });
  }

  async decideListing(
    adminId: string,
    propertyId: string,
    input: {
      decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED' | 'SUSPENDED';
      reason: string;
    },
  ) {
    const prop = await this.prisma.property.findUnique({
      where: { id: propertyId },
      include: {
        verifications: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!prop || prop.isDemo) {
      throw new NotFoundException('Real property listing not found');
    }

    const nextStatus = input.decision as PropertyStatus;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.property.update({
        where: { id: propertyId },
        data: {
          status: nextStatus,
          lastDecisionReason: input.reason,
          publishedAt:
            nextStatus === PropertyStatus.APPROVED ? now : prop.publishedAt,
        },
      });

      const latestVerif = prop.verifications[0];
      if (latestVerif) {
        await tx.propertyVerification.update({
          where: { id: latestVerif.id },
          data: {
            status: nextStatus,
            reviewerId: adminId,
            reviewedAt: now,
            decisionReason: input.reason,
          },
        });
        await tx.verificationEvent.create({
          data: {
            propertyVerificationId: latestVerif.id,
            actorId: adminId,
            previousStatus: prop.status,
            newStatus: nextStatus,
            note: input.reason,
          },
        });
      }

      await tx.moderationAction.create({
        data: {
          actorId: adminId,
          targetType: 'PROPERTY',
          targetId: propertyId,
          action: `LISTING_${nextStatus}`,
          reason: input.reason,
        },
      });

      await this.audit.log(
        {
          actorId: adminId,
          action: 'LISTING_MODERATION_DECISION',
          entityType: 'Property',
          entityId: propertyId,
          metadata: { previousStatus: prop.status, nextStatus, reason: input.reason },
        },
        tx,
      );

      return next;
    });

    await this.notifications.dispatch({
      userId: prop.ownerId,
      type: NotificationType.LISTING_DECISION,
      title: `Listing "${prop.title}" ${nextStatus.toLowerCase().replace('_', ' ')}`,
      body: input.reason,
      actionUrl: '/owner/properties',
      idempotencyKey: `listing-decision:${propertyId}:${updated.updatedAt.toISOString()}`,
    });

    return updated;
  }

  async listComplaints() {
    return this.prisma.complaint.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        reporter: { select: { id: true, fullName: true, email: true, role: true } },
        evidence: {
          select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
        },
      },
    });
  }

  async resolveComplaint(
    adminId: string,
    complaintId: string,
    input: {
      status: ComplaintStatus;
      adminNote: string;
      resolutionSummary?: string;
    },
  ) {
    const cmp = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
    });
    if (!cmp) throw new NotFoundException('Complaint not found');

    const isTerminal =
      input.status === ComplaintStatus.RESOLVED ||
      input.status === ComplaintStatus.CLOSED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.complaint.update({
        where: { id: complaintId },
        data: {
          status: input.status,
          assignedAdminId: adminId,
          adminNote: input.adminNote,
          resolutionSummary: input.resolutionSummary ?? cmp.resolutionSummary,
          resolvedAt: isTerminal ? new Date() : null,
        },
      });

      await tx.moderationAction.create({
        data: {
          actorId: adminId,
          targetType: 'COMPLAINT',
          targetId: complaintId,
          action: `COMPLAINT_${input.status}`,
          reason: input.adminNote,
        },
      });

      await this.audit.log(
        {
          actorId: adminId,
          action: 'COMPLAINT_UPDATED',
          entityType: 'Complaint',
          entityId: complaintId,
          metadata: { previousStatus: cmp.status, nextStatus: input.status },
        },
        tx,
      );

      return next;
    });

    await this.notifications.dispatch({
      userId: cmp.reporterId,
      type: NotificationType.COMPLAINT_UPDATE,
      title: `Complaint ${cmp.complaintCode} updated: ${input.status}`,
      body: input.resolutionSummary || input.adminNote,
      actionUrl: '/complaints',
      idempotencyKey: `cmp-upd:${complaintId}:${updated.updatedAt.toISOString()}`,
    });

    return updated;
  }

  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        status: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        createdAt: true,
        ownerProfile: { select: { verificationStatus: true } },
      },
    });
  }

  async updateUserStatus(
    adminId: string,
    targetUserId: string,
    status: AccountStatus,
    reason: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException('Super Admin account status cannot be modified here');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: targetUserId },
        data: { status },
        select: { id: true, email: true, fullName: true, role: true, status: true },
      });

      if (status !== AccountStatus.ACTIVE) {
        await tx.session.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.moderationAction.create({
        data: {
          actorId: adminId,
          targetType: 'USER',
          targetId: targetUserId,
          action: `USER_STATUS_${status}`,
          reason,
        },
      });

      await this.audit.log(
        {
          actorId: adminId,
          action: 'USER_STATUS_MODERATED',
          entityType: 'User',
          entityId: targetUserId,
          metadata: { previousStatus: user.status, nextStatus: status, reason },
        },
        tx,
      );

      return updated;
    });
  }

  async listReviews() {
    return this.prisma.review.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { id: true, title: true } },
        student: { select: { id: true, fullName: true } },
        reports: true,
      },
    });
  }

  async moderateReview(
    adminId: string,
    reviewId: string,
    status: ReviewStatus,
    reason: string,
  ) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException('Review not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({
        where: { id: reviewId },
        data: { status },
      });
      await tx.moderationAction.create({
        data: {
          actorId: adminId,
          targetType: 'REVIEW',
          targetId: reviewId,
          action: `REVIEW_${status}`,
          reason,
        },
      });
      await this.audit.log(
        {
          actorId: adminId,
          action: 'REVIEW_MODERATED',
          entityType: 'Review',
          entityId: reviewId,
          metadata: { status, reason },
        },
        tx,
      );
      return updated;
    });
  }

  async listAuditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(250, limit),
      include: {
        actor: { select: { id: true, email: true, fullName: true, role: true } },
      },
    });
  }

  async listSettings() {
    return this.prisma.platformSetting.findMany({ orderBy: { key: 'asc' } });
  }

  async updateSetting(
    adminId: string,
    key: string,
    valueJson: unknown,
    description?: string,
  ) {
    const updated = await this.prisma.platformSetting.upsert({
      where: { key },
      create: {
        key,
        valueJson: valueJson as Prisma.InputJsonValue,
        description: description ?? null,
        updatedById: adminId,
      },
      update: {
        valueJson: valueJson as Prisma.InputJsonValue,
        ...(description !== undefined ? { description } : {}),
        updatedById: adminId,
      },
    });

    await this.audit.log({
      actorId: adminId,
      action: 'PLATFORM_SETTING_UPDATED',
      entityType: 'PlatformSetting',
      entityId: key,
      metadata: { valueJson },
    });

    return updated;
  }
}
