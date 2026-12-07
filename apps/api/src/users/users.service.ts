import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  NotificationType,
  VerificationDocumentType,
  VerificationStatus,
} from '@prisma/client';
import { StorageAdapter } from '../adapters/storage.adapter';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async getStudentMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { studentProfile: true },
    });
    if (!user) throw new NotFoundException('Student not found');
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      emailVerifiedAt: user.emailVerifiedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
      profile: user.studentProfile,
    };
  }

  async updateStudentMe(
    userId: string,
    input: {
      fullName?: string;
      phone?: string;
      collegeName?: string;
      courseYear?: string;
      preferredLocalities?: string[];
      budgetMinInr?: number;
      budgetMaxInr?: number;
      bio?: string;
      emergencyContactName?: string;
      emergencyContactRelation?: string;
    },
  ) {
    if (
      input.budgetMinInr !== undefined &&
      input.budgetMaxInr !== undefined &&
      input.budgetMinInr > input.budgetMaxInr
    ) {
      throw new BadRequestException('Minimum budget cannot exceed maximum budget');
    }

    if (input.phone) {
      const conflict = await this.prisma.user.findFirst({
        where: { phone: input.phone, id: { not: userId } },
      });
      if (conflict) {
        throw new ConflictException('Mobile number is already in use');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({ where: { id: userId } });
      if (!existingUser) throw new NotFoundException('User not found');

      const phoneChanged =
        input.phone !== undefined && input.phone !== existingUser.phone;

      if (input.fullName !== undefined || input.phone !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(phoneChanged ? { phoneVerifiedAt: null } : {}),
          },
        });
      }

      await tx.studentProfile.upsert({
        where: { userId },
        create: {
          userId,
          collegeName: input.collegeName,
          courseYear: input.courseYear,
          preferredLocalitiesJson: input.preferredLocalities ?? [],
          budgetMinInr: input.budgetMinInr,
          budgetMaxInr: input.budgetMaxInr,
          bio: input.bio,
          emergencyContactName: input.emergencyContactName,
          emergencyContactRelation: input.emergencyContactRelation,
        },
        update: {
          ...(input.collegeName !== undefined ? { collegeName: input.collegeName } : {}),
          ...(input.courseYear !== undefined ? { courseYear: input.courseYear } : {}),
          ...(input.preferredLocalities !== undefined
            ? { preferredLocalitiesJson: input.preferredLocalities }
            : {}),
          ...(input.budgetMinInr !== undefined ? { budgetMinInr: input.budgetMinInr } : {}),
          ...(input.budgetMaxInr !== undefined ? { budgetMaxInr: input.budgetMaxInr } : {}),
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          ...(input.emergencyContactName !== undefined
            ? { emergencyContactName: input.emergencyContactName }
            : {}),
          ...(input.emergencyContactRelation !== undefined
            ? { emergencyContactRelation: input.emergencyContactRelation }
            : {}),
        },
      });
    });

    return this.getStudentMe(userId);
  }

  async getOwnerMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        ownerProfile: true,
        ownerVerifications: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { events: { orderBy: { createdAt: 'desc' } } },
        },
        verificationDocuments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            documentType: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            propertyId: true,
            createdAt: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Owner not found');
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      emailVerifiedAt: user.emailVerifiedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
      profile: user.ownerProfile,
      verifications: user.ownerVerifications,
      documents: user.verificationDocuments,
    };
  }

  async updateOwnerMe(
    userId: string,
    input: {
      fullName?: string;
      phone?: string;
      displayName?: string;
      bio?: string;
      addressLine?: string;
      locality?: string;
      allowPhoneDisclosureOnConfirmation?: boolean;
    },
  ) {
    if (input.phone) {
      const conflict = await this.prisma.user.findFirst({
        where: { phone: input.phone, id: { not: userId } },
      });
      if (conflict) throw new ConflictException('Mobile number is already in use');
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id: userId } });
      if (!existing) throw new NotFoundException('User not found');

      const phoneChanged =
        input.phone !== undefined && input.phone !== existing.phone;

      if (input.fullName !== undefined || input.phone !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(phoneChanged ? { phoneVerifiedAt: null } : {}),
          },
        });
      }

      await tx.ownerProfile.upsert({
        where: { userId },
        create: {
          userId,
          displayName: input.displayName || existing.fullName,
          bio: input.bio,
          addressLine: input.addressLine,
          locality: input.locality,
          allowPhoneDisclosureOnConfirmation:
            input.allowPhoneDisclosureOnConfirmation ?? false,
        },
        update: {
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
          ...(input.locality !== undefined ? { locality: input.locality } : {}),
          ...(input.allowPhoneDisclosureOnConfirmation !== undefined
            ? {
                allowPhoneDisclosureOnConfirmation:
                  input.allowPhoneDisclosureOnConfirmation,
              }
            : {}),
        },
      });
    });

    return this.getOwnerMe(userId);
  }

  async uploadOwnerVerificationDoc(
    ownerId: string,
    file: Express.Multer.File,
    documentType: VerificationDocumentType,
    propertyId?: string,
  ) {
    if (propertyId) {
      const prop = await this.prisma.property.findFirst({
        where: { id: propertyId, ownerId },
      });
      if (!prop) throw new NotFoundException('Property not found for owner');
    }

    const stored = await this.storage.saveValidatedUpload({
      buffer: file.buffer,
      declaredMime: file.mimetype,
      originalName: file.originalname,
      visibility: 'private',
      folder: `verification-docs/${ownerId}`,
      maxBytes: 8 * 1024 * 1024,
    });

    const doc = await this.prisma.verificationDocument.create({
      data: {
        ownerId,
        propertyId: propertyId ?? null,
        documentType,
        originalName: file.originalname.slice(0, 190),
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        storageKey: stored.storageKey,
      },
      select: {
        id: true,
        documentType: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        propertyId: true,
        createdAt: true,
      },
    });

    await this.audit.log({
      actorId: ownerId,
      action: 'VERIFICATION_DOC_UPLOADED',
      entityType: 'VerificationDocument',
      entityId: doc.id,
      metadata: { documentType },
    });

    return doc;
  }

  async submitOwnerVerification(ownerId: string, note?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: ownerId },
      include: {
        ownerProfile: true,
        verificationDocuments: true,
      },
    });
    if (!user || !user.ownerProfile) {
      throw new NotFoundException('Owner profile not found');
    }

    const missing: string[] = [];
    if (!user.emailVerifiedAt) missing.push('Verify email address');
    if (!user.phoneVerifiedAt) missing.push('Verify mobile number');
    const hasIdentity = user.verificationDocuments.some(
      (d) => d.documentType === VerificationDocumentType.IDENTITY_PROOF,
    );
    const hasOwnershipOrAuth = user.verificationDocuments.some(
      (d) =>
        d.documentType === VerificationDocumentType.OWNERSHIP_PROOF ||
        d.documentType === VerificationDocumentType.AUTHORIZATION_LETTER,
    );
    if (!hasIdentity) missing.push('Upload identity proof');
    if (!hasOwnershipOrAuth) {
      missing.push('Upload ownership proof or rental authorization letter');
    }

    if (missing.length > 0) {
      throw new BadRequestException({
        code: 'VERIFICATION_INCOMPLETE',
        message: `Complete the following before submitting verification: ${missing.join('; ')}`,
      });
    }

    const previousCount = await this.prisma.ownerVerification.count({
      where: { ownerId },
    });

    const verification = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ownerVerification.create({
        data: {
          ownerId,
          status: VerificationStatus.PENDING_REVIEW,
          submissionNote: note ?? null,
          version: previousCount + 1,
        },
      });

      await tx.ownerProfile.update({
        where: { userId: ownerId },
        data: { verificationStatus: VerificationStatus.PENDING_REVIEW },
      });

      await tx.verificationEvent.create({
        data: {
          ownerVerificationId: created.id,
          actorId: ownerId,
          previousStatus: user.ownerProfile?.verificationStatus ?? null,
          newStatus: VerificationStatus.PENDING_REVIEW,
          note: note ?? 'Submitted for review',
        },
      });

      await this.audit.log(
        {
          actorId: ownerId,
          action: 'OWNER_VERIFICATION_SUBMITTED',
          entityType: 'OwnerVerification',
          entityId: created.id,
        },
        tx,
      );

      return created;
    });

    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN', status: AccountStatus.ACTIVE },
    });
    if (admin) {
      await this.notifications.dispatch({
        userId: admin.id,
        type: NotificationType.VERIFICATION_RESULT,
        title: 'New owner verification awaiting review',
        body: `${user.fullName} submitted identity and ownership proof for review.`,
        actionUrl: '/admin/verifications',
        idempotencyKey: `owner-verif-submitted:${verification.id}`,
      });
    }

    return verification;
  }
}
