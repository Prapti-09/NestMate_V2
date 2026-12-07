import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  ComplaintCategory,
  ComplaintStatus,
  NotificationType,
  ReviewStatus,
  TenancyStatus,
} from '@prisma/client';
import * as crypto from 'node:crypto';
import { StorageAdapter } from '../adapters/storage.adapter';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async createComplaint(
    reporterId: string,
    input: {
      category: ComplaintCategory;
      subjectType: string;
      subjectId?: string;
      title: string;
      description: string;
    },
  ) {
    const code = `CMP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const complaint = await this.prisma.complaint.create({
      data: {
        complaintCode: code,
        reporterId,
        category: input.category,
        subjectType: input.subjectType,
        subjectId: input.subjectId ?? null,
        title: input.title,
        description: input.description,
        status: ComplaintStatus.SUBMITTED,
      },
    });

    await this.audit.log({
      actorId: reporterId,
      action: 'COMPLAINT_SUBMITTED',
      entityType: 'Complaint',
      entityId: complaint.id,
      metadata: { category: input.category, complaintCode: code },
    });

    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN', status: AccountStatus.ACTIVE },
    });
    if (admin) {
      await this.notifications.dispatch({
        userId: admin.id,
        type: NotificationType.COMPLAINT_UPDATE,
        title: `New complaint ${code}`,
        body: `${input.title} (${input.category}) submitted for moderation review.`,
        actionUrl: '/admin/complaints',
        idempotencyKey: `cmp-new:${complaint.id}`,
      });
    }

    return complaint;
  }

  async listMyComplaints(reporterId: string) {
    return this.prisma.complaint.findMany({
      where: { reporterId },
      orderBy: { createdAt: 'desc' },
      include: {
        evidence: {
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async uploadComplaintEvidence(
    reporterId: string,
    complaintId: string,
    file: Express.Multer.File,
  ) {
    const cmp = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
    });
    if (!cmp) throw new NotFoundException('Complaint not found');
    if (cmp.reporterId !== reporterId) {
      throw new ForbiddenException('Not authorized to attach evidence to this complaint');
    }

    const stored = await this.storage.saveValidatedUpload({
      buffer: file.buffer,
      declaredMime: file.mimetype,
      originalName: file.originalname,
      visibility: 'private',
      folder: `complaint-evidence/${complaintId}`,
      maxBytes: 6 * 1024 * 1024,
    });

    return this.prisma.complaintEvidence.create({
      data: {
        complaintId,
        originalName: file.originalname.slice(0, 190),
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        storageKey: stored.storageKey,
      },
    });
  }

  async createReview(
    studentId: string,
    input: { tenancyId: string; rating: number; title: string; comment: string },
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: input.tenancyId },
      include: { review: true },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.studentId !== studentId) {
      throw new ForbiddenException('Only the tenant of this stay can submit a review');
    }
    if (tenancy.status !== TenancyStatus.COMPLETED) {
      throw new BadRequestException(
        'Reviews can only be submitted after completing a verified tenancy',
      );
    }
    if (tenancy.review) {
      throw new ConflictException('A review has already been submitted for this tenancy');
    }

    return this.prisma.review.create({
      data: {
        tenancyId: tenancy.id,
        propertyId: tenancy.propertyId,
        studentId,
        rating: input.rating,
        title: input.title,
        comment: input.comment,
        status: ReviewStatus.PUBLISHED,
      },
    });
  }

  async listPropertyReviews(propertyId: string) {
    return this.prisma.review.findMany({
      where: { propertyId, status: ReviewStatus.PUBLISHED },
      orderBy: { createdAt: 'desc' },
      include: {
        student: { select: { id: true, fullName: true } },
      },
    });
  }

  async reportReview(reporterId: string, reviewId: string, reason: string) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
    });
    if (!review) throw new NotFoundException('Review not found');

    return this.prisma.reviewReport.create({
      data: {
        reviewId,
        reporterId,
        reason,
      },
    });
  }
}
