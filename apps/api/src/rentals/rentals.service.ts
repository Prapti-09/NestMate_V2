import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BookingStatus,
  CancellationStatus,
  NotificationType,
  Prisma,
  PropertyStatus,
  RentalRequestStatus,
  RoomStatus,
  TenancyStatus,
  UserRole,
} from '@prisma/client';
import { doIntervalsOverlap, toUtcDateOnly } from '@nestmate/shared';
import { StorageAdapter } from '../adapters/storage.adapter';
import { AuditService } from '../audit/audit.service';
import { loadConfig } from '../common/env';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RentalsService {
  private readonly config = loadConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
    private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async createRentalRequest(
    studentId: string,
    roomId: string,
    input: {
      moveInDate: string;
      moveOutDate: string;
      expectedMonths: number;
      studentMessage?: string;
      budgetMonthlyInr?: number;
    },
  ) {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: {
        property: true,
        bookings: { where: { status: BookingStatus.CONFIRMED } },
        blockouts: true,
      },
    });
    if (!room || room.archivedAt || room.property.archivedAt) {
      throw new NotFoundException('Room not found');
    }

    if (room.property.isDemo) {
      throw new ForbiddenException({
        code: 'DEMO_LISTING_NOT_BOOKABLE',
        message:
          'This is a sample demo listing and cannot accept real rental requests or bookings.',
      });
    }

    if (room.property.status !== PropertyStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'LISTING_NOT_APPROVED',
        message: 'Rental requests can only be submitted for approved listings.',
      });
    }

    if (room.status === RoomStatus.MAINTENANCE || room.status === RoomStatus.ARCHIVED) {
      throw new BadRequestException('Selected room is not available for requests');
    }

    const moveIn = toUtcDateOnly(input.moveInDate);
    const moveOut = toUtcDateOnly(input.moveOutDate);
    if (moveOut <= moveIn) {
      throw new BadRequestException('Move-out date must be after move-in date');
    }

    for (const b of room.bookings) {
      if (doIntervalsOverlap(moveIn, moveOut, b.startDate, b.endDate)) {
        throw new ConflictException(
          'Room already has a confirmed booking overlapping these dates',
        );
      }
    }
    for (const bl of room.blockouts) {
      if (doIntervalsOverlap(moveIn, moveOut, bl.startDate, bl.endDate)) {
        throw new ConflictException(
          'Room is blocked for maintenance during these dates',
        );
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const request = await tx.rentalRequest.create({
        data: {
          studentId,
          propertyId: room.propertyId,
          roomId: room.id,
          moveInDate: moveIn,
          moveOutDate: moveOut,
          expectedMonths: input.expectedMonths,
          requestedRentInr: room.monthlyRentInr,
          requestedDepositInr: room.securityDepositInr,
          currency: room.currency,
          budgetMonthlyInr: input.budgetMonthlyInr
            ? input.budgetMonthlyInr.toFixed(2)
            : null,
          studentMessage: input.studentMessage ?? null,
          status: RentalRequestStatus.PENDING,
        },
      });

      await tx.requestHistory.create({
        data: {
          rentalRequestId: request.id,
          actorId: studentId,
          previousStatus: null,
          newStatus: RentalRequestStatus.PENDING,
          reason: input.studentMessage ?? 'Initial rental request submitted',
        },
      });

      await tx.proposedTerms.create({
        data: {
          rentalRequestId: request.id,
          version: 1,
          proposedById: studentId,
          monthlyRentInr: room.monthlyRentInr,
          securityDepositInr: room.securityDepositInr,
          currency: room.currency,
          moveInDate: moveIn,
          moveOutDate: moveOut,
          rentDueDay: 5,
          houseRulesSnapshot: room.property.houseRules,
          isActive: true,
        },
      });

      return request;
    });

    await this.notifications.dispatch({
      userId: room.property.ownerId,
      type: NotificationType.RENTAL_REQUEST_NEW,
      title: 'New rental request received',
      body: `A student requested ${room.name} at ${room.property.title} from ${input.moveInDate} to ${input.moveOutDate}.`,
      actionUrl: '/owner/requests',
      idempotencyKey: `req-new:${created.id}`,
    });

    return this.getRequestDetail(created.id, studentId, UserRole.STUDENT);
  }

  async listStudentRequests(studentId: string) {
    await this.expireStaleAcceptances();
    return this.prisma.rentalRequest.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: {
        property: {
          select: { id: true, title: true, locality: true, pinCode: true },
        },
        room: {
          select: { id: true, name: true, occupancyType: true },
        },
        proposedTerms: { orderBy: { version: 'desc' } },
        history: { orderBy: { createdAt: 'desc' } },
        booking: {
          include: { tenancy: { select: { id: true, status: true } } },
        },
      },
    });
  }

  async listOwnerRequests(ownerId: string) {
    await this.expireStaleAcceptances();
    return this.prisma.rentalRequest.findMany({
      where: { property: { ownerId, isDemo: false } },
      orderBy: { createdAt: 'desc' },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            emailVerifiedAt: true,
            phoneVerifiedAt: true,
            studentProfile: {
              select: {
                collegeName: true,
                courseYear: true,
                bio: true,
              },
            },
          },
        },
        property: { select: { id: true, title: true, locality: true } },
        room: { select: { id: true, name: true, occupancyType: true } },
        proposedTerms: { orderBy: { version: 'desc' } },
        history: { orderBy: { createdAt: 'desc' } },
        booking: { select: { id: true, status: true } },
      },
    });
  }

  async getRequestDetail(requestId: string, userId: string, role: UserRole) {
    const req = await this.prisma.rentalRequest.findUnique({
      where: { id: requestId },
      include: {
        property: { select: { id: true, title: true, locality: true, ownerId: true } },
        room: true,
        proposedTerms: { orderBy: { version: 'desc' } },
        history: { orderBy: { createdAt: 'desc' } },
        booking: { include: { terms: true, tenancy: true } },
      },
    });
    if (!req) throw new NotFoundException('Rental request not found');
    if (
      req.studentId !== userId &&
      req.property.ownerId !== userId &&
      role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException('Not authorized to view this rental request');
    }
    return req;
  }

  async withdrawRequest(studentId: string, requestId: string, reason?: string) {
    const req = await this.prisma.rentalRequest.findUnique({
      where: { id: requestId },
      include: { property: true },
    });
    if (!req) throw new NotFoundException('Rental request not found');
    if (req.studentId !== studentId) {
      throw new ForbiddenException('Only the requesting student can withdraw');
    }

    const withdrawable: RentalRequestStatus[] = [
      RentalRequestStatus.PENDING,
      RentalRequestStatus.UNDER_REVIEW,
      RentalRequestStatus.INFORMATION_REQUESTED,
      RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
    ];
    if (!withdrawable.includes(req.status)) {
      throw new BadRequestException(
        `Confirmed or terminal requests (${req.status}) cannot be withdrawn; use cancellation workflow if confirmed.`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.WITHDRAWN },
      });
      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: studentId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.WITHDRAWN,
          reason: reason ?? 'Withdrawn by student',
        },
      });
      return next;
    });

    await this.notifications.dispatch({
      userId: req.property.ownerId,
      type: NotificationType.RENTAL_REQUEST_STATUS,
      title: 'Rental request withdrawn',
      body: `Student withdrew their request for ${req.property.title}.`,
      actionUrl: '/owner/requests',
      idempotencyKey: `req-withdraw:${requestId}`,
    });

    return updated;
  }

  async respondToInfoRequest(
    studentId: string,
    requestId: string,
    message: string,
  ) {
    const req = await this.prisma.rentalRequest.findUnique({
      where: { id: requestId },
      include: { property: true },
    });
    if (!req) throw new NotFoundException('Rental request not found');
    if (req.studentId !== studentId) {
      throw new ForbiddenException('Not authorized');
    }
    if (req.status !== RentalRequestStatus.INFORMATION_REQUESTED) {
      throw new BadRequestException('Request is not awaiting additional information');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.UNDER_REVIEW },
      });
      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: studentId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.UNDER_REVIEW,
          reason: message,
        },
      });
      return next;
    });

    await this.notifications.dispatch({
      userId: req.property.ownerId,
      type: NotificationType.RENTAL_REQUEST_STATUS,
      title: 'Applicant provided requested information',
      body: `Student responded on ${req.property.title}: "${message.slice(0, 120)}"`,
      actionUrl: '/owner/requests',
      idempotencyKey: `req-info-resp:${requestId}:${updated.updatedAt.toISOString()}`,
    });

    return updated;
  }

  async ownerMarkUnderReview(ownerId: string, requestId: string, note?: string) {
    const req = await this.assertOwnerRequest(ownerId, requestId);
    if (req.status !== RentalRequestStatus.PENDING) {
      throw new BadRequestException('Only pending requests can move to UNDER_REVIEW');
    }

    return this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.UNDER_REVIEW },
      });
      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: ownerId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.UNDER_REVIEW,
          reason: note ?? 'Owner started review',
        },
      });
      return next;
    });
  }

  async ownerRequestInfo(ownerId: string, requestId: string, message: string) {
    const req = await this.assertOwnerRequest(ownerId, requestId);
    if (
      req.status !== RentalRequestStatus.PENDING &&
      req.status !== RentalRequestStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException('Cannot request info in current state');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.INFORMATION_REQUESTED },
      });
      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: ownerId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.INFORMATION_REQUESTED,
          reason: message,
        },
      });
      return next;
    });

    await this.notifications.dispatch({
      userId: req.studentId,
      type: NotificationType.INFO_REQUESTED,
      title: 'Owner requested more information',
      body: `Owner asked regarding ${req.property.title}: "${message.slice(0, 140)}"`,
      actionUrl: '/requests',
      idempotencyKey: `req-info:${requestId}:${updated.updatedAt.toISOString()}`,
    });

    return updated;
  }

  async ownerProposeTerms(
    ownerId: string,
    requestId: string,
    input: {
      monthlyRentInr: number;
      securityDepositInr: number;
      moveInDate: string;
      moveOutDate: string;
      rentDueDay: number;
      houseRulesSnapshot?: string;
      additionalTerms?: string;
    },
  ) {
    const req = await this.assertOwnerRequest(ownerId, requestId);
    const allowed: RentalRequestStatus[] = [
      RentalRequestStatus.PENDING,
      RentalRequestStatus.UNDER_REVIEW,
      RentalRequestStatus.INFORMATION_REQUESTED,
    ];
    if (!allowed.includes(req.status)) {
      throw new BadRequestException('Cannot propose terms in current request state');
    }

    const moveIn = toUtcDateOnly(input.moveInDate);
    const moveOut = toUtcDateOnly(input.moveOutDate);
    if (moveOut <= moveIn) {
      throw new BadRequestException('Move-out date must be after move-in date');
    }

    const latest = await this.prisma.proposedTerms.findFirst({
      where: { rentalRequestId: requestId },
      orderBy: { version: 'desc' },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    return this.prisma.$transaction(async (tx) => {
      await tx.proposedTerms.updateMany({
        where: { rentalRequestId: requestId, isActive: true },
        data: { isActive: false },
      });

      const terms = await tx.proposedTerms.create({
        data: {
          rentalRequestId: requestId,
          version: nextVersion,
          proposedById: ownerId,
          monthlyRentInr: input.monthlyRentInr.toFixed(2),
          securityDepositInr: input.securityDepositInr.toFixed(2),
          moveInDate: moveIn,
          moveOutDate: moveOut,
          rentDueDay: input.rentDueDay,
          houseRulesSnapshot:
            input.houseRulesSnapshot ?? req.property.houseRules ?? null,
          additionalTerms: input.additionalTerms ?? null,
          isActive: true,
        },
      });

      await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.UNDER_REVIEW },
      });

      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: ownerId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.UNDER_REVIEW,
          termsVersion: nextVersion,
          reason: `Owner proposed terms v${nextVersion}`,
        },
      });

      return terms;
    });
  }

  async ownerAcceptForStudentConfirmation(
    ownerId: string,
    requestId: string,
    reason?: string,
  ) {
    const req = await this.assertOwnerRequest(ownerId, requestId);
    const allowed: RentalRequestStatus[] = [
      RentalRequestStatus.PENDING,
      RentalRequestStatus.UNDER_REVIEW,
      RentalRequestStatus.INFORMATION_REQUESTED,
    ];
    if (!allowed.includes(req.status)) {
      throw new BadRequestException(
        `Request in status ${req.status} cannot be accepted`,
      );
    }

    const activeTerms = await this.prisma.proposedTerms.findFirst({
      where: { rentalRequestId: requestId, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!activeTerms) {
      throw new BadRequestException('No active proposed terms found');
    }

    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: 'owner_accept_expiry_hours' },
    });
    const expiryHours =
      setting && typeof setting.valueJson === 'number'
        ? setting.valueJson
        : this.config.ownerAcceptExpiryHours;
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    // IMPORTANT: Owner acceptance NEVER creates a booking alone.
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: {
          status: RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
          ownerAcceptExpiresAt: expiresAt,
        },
      });

      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: ownerId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
          termsVersion: activeTerms.version,
          reason:
            reason ??
            'Owner accepted; awaiting student mutual confirmation of terms',
        },
      });

      return next;
    });

    await this.notifications.dispatch({
      userId: req.studentId,
      type: NotificationType.RENTAL_REQUEST_STATUS,
      title: 'Owner accepted your request — confirm terms to book',
      body: `Please review and confirm terms v${activeTerms.version} for ${req.property.title} before ${expiresAt.toISOString().slice(0, 16)} UTC.`,
      actionUrl: '/requests',
      idempotencyKey: `req-owner-accept:${requestId}:${activeTerms.version}`,
    });

    return updated;
  }

  async ownerRejectRequest(ownerId: string, requestId: string, reason: string) {
    const req = await this.assertOwnerRequest(ownerId, requestId);
    const terminal: RentalRequestStatus[] = [
      RentalRequestStatus.CONFIRMED,
      RentalRequestStatus.REJECTED,
      RentalRequestStatus.WITHDRAWN,
      RentalRequestStatus.CANCELLED,
    ];
    if (terminal.includes(req.status)) {
      throw new BadRequestException('Request is already in a terminal state');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.REJECTED },
      });
      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: ownerId,
          previousStatus: req.status,
          newStatus: RentalRequestStatus.REJECTED,
          reason,
        },
      });
      return next;
    });

    await this.notifications.dispatch({
      userId: req.studentId,
      type: NotificationType.RENTAL_REQUEST_STATUS,
      title: 'Rental request declined',
      body: `Your request for ${req.property.title} was declined. Reason: ${reason}`,
      actionUrl: '/requests',
      idempotencyKey: `req-reject:${requestId}`,
    });

    return updated;
  }

  /**
   * Student mutual confirmation: locks room row in MySQL, checks date overlap,
   * and atomically creates immutable Booking, BookingTerms, Tenancy, RentSchedule,
   * SecurityDeposit, and initial RentDues.
   */
  async studentConfirmTerms(
    studentId: string,
    requestId: string,
    termsId: string,
  ) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        // Lock the target room row FIRST under ReadCommitted so concurrent
        // transactions serialize here and always read fresh committed bookings.
        await tx.$queryRawUnsafe(
          'SELECT r.id FROM rooms r INNER JOIN rental_requests rr ON rr.room_id = r.id WHERE rr.id = ? FOR UPDATE',
          requestId,
        );

        const req = await tx.rentalRequest.findUnique({
          where: { id: requestId },
          include: { property: true, room: true },
        });
        if (!req) throw new NotFoundException('Rental request not found');
        if (req.studentId !== studentId) {
          throw new ForbiddenException('Only the requesting student can confirm terms');
        }

        const refreshedReq = req;

      if (
        refreshedReq.status !==
        RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION
      ) {
        throw new ConflictException(
          `Request cannot be confirmed in status ${refreshedReq.status}`,
        );
      }

      if (
        refreshedReq.ownerAcceptExpiresAt &&
        refreshedReq.ownerAcceptExpiresAt.getTime() <= Date.now()
      ) {
        await tx.rentalRequest.update({
          where: { id: requestId },
          data: { status: RentalRequestStatus.EXPIRED },
        });
        await tx.requestHistory.create({
          data: {
            rentalRequestId: requestId,
            actorId: studentId,
            previousStatus: refreshedReq.status,
            newStatus: RentalRequestStatus.EXPIRED,
            reason: 'Acceptance window expired before confirmation',
          },
        });
        throw new ConflictException('Owner acceptance offer has expired');
      }

      const terms = await tx.proposedTerms.findFirst({
        where: { id: termsId, rentalRequestId: requestId, isActive: true },
      });
      if (!terms) {
        throw new BadRequestException('Selected proposed terms are not active');
      }

      // Check overlapping CONFIRMED bookings
      const existingBookings = await tx.booking.findMany({
        where: { roomId: req.roomId, status: BookingStatus.CONFIRMED },
      });
      for (const b of existingBookings) {
        if (
          doIntervalsOverlap(
            terms.moveInDate,
            terms.moveOutDate,
            b.startDate,
            b.endDate,
          )
        ) {
          throw new ConflictException({
            code: 'BOOKING_DATE_CONFLICT',
            message:
              'Another confirmed booking overlaps the selected dates for this room',
          });
        }
      }

      // Check overlapping blockouts
      const blockouts = await tx.roomBlockout.findMany({
        where: { roomId: req.roomId },
      });
      for (const bl of blockouts) {
        if (
          doIntervalsOverlap(
            terms.moveInDate,
            terms.moveOutDate,
            bl.startDate,
            bl.endDate,
          )
        ) {
          throw new ConflictException({
            code: 'ROOM_BLOCKOUT_CONFLICT',
            message: 'Room is blocked during the selected dates',
          });
        }
      }

      const now = new Date();
      await tx.proposedTerms.update({
        where: { id: terms.id },
        data: { studentAgreedAt: now },
      });

      await tx.rentalRequest.update({
        where: { id: requestId },
        data: { status: RentalRequestStatus.CONFIRMED },
      });

      await tx.requestHistory.create({
        data: {
          rentalRequestId: requestId,
          actorId: studentId,
          previousStatus: refreshedReq.status,
          newStatus: RentalRequestStatus.CONFIRMED,
          termsVersion: terms.version,
          reason: 'Student explicitly agreed to proposed terms; booking confirmed',
        },
      });

      const booking = await tx.booking.create({
        data: {
          rentalRequestId: requestId,
          studentId,
          ownerId: req.property.ownerId,
          propertyId: req.propertyId,
          roomId: req.roomId,
          startDate: terms.moveInDate,
          endDate: terms.moveOutDate,
          status: BookingStatus.CONFIRMED,
          confirmedAt: now,
        },
      });

      await tx.bookingTerms.create({
        data: {
          bookingId: booking.id,
          version: 1,
          monthlyRentInr: terms.monthlyRentInr,
          securityDepositInr: terms.securityDepositInr,
          currency: terms.currency,
          startDate: terms.moveInDate,
          endDate: terms.moveOutDate,
          rentDueDay: terms.rentDueDay,
          houseRulesSnapshot: terms.houseRulesSnapshot,
          additionalTerms: terms.additionalTerms,
          agreedByStudentAt: now,
          agreedByOwnerAt: terms.createdAt,
        },
      });

      const tenancy = await tx.tenancy.create({
        data: {
          bookingId: booking.id,
          studentId,
          ownerId: req.property.ownerId,
          propertyId: req.propertyId,
          roomId: req.roomId,
          startDate: terms.moveInDate,
          endDate: terms.moveOutDate,
          monthlyRentInr: terms.monthlyRentInr,
          securityDepositInr: terms.securityDepositInr,
          currency: terms.currency,
          rentDueDay: terms.rentDueDay,
          status: TenancyStatus.SCHEDULED,
        },
      });

      await tx.tenancyEvent.create({
        data: {
          tenancyId: tenancy.id,
          actorId: studentId,
          eventType: 'TENANCY_CREATED',
          details: { bookingId: booking.id, termsVersion: terms.version },
        },
      });

      await tx.rentSchedule.create({
        data: {
          tenancyId: tenancy.id,
          monthlyRentInr: terms.monthlyRentInr,
          currency: terms.currency,
          dueDay: terms.rentDueDay,
          startDate: terms.moveInDate,
          endDate: terms.moveOutDate,
          isActive: true,
        },
      });

      await tx.securityDeposit.create({
        data: {
          tenancyId: tenancy.id,
          expectedInr: terms.securityDepositInr,
          currency: terms.currency,
        },
      });

      await this.ledgerService.generateMonthlyDuesInTx(tx, tenancy.id);

      await this.audit.log(
        {
          actorId: studentId,
          action: 'BOOKING_MUTUALLY_CONFIRMED',
          entityType: 'Booking',
          entityId: booking.id,
          metadata: { tenancyId: tenancy.id, roomId: req.roomId },
        },
        tx,
      );

      return { booking, tenancy, ownerId: req.property.ownerId, title: req.property.title };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    await Promise.all([
      this.notifications.dispatch({
        userId: result.ownerId,
        type: NotificationType.BOOKING_CONFIRMED,
        title: 'Booking mutually confirmed',
        body: `Student confirmed terms for ${result.title}. Tenancy schedule and NestLedger dues are active.`,
        actionUrl: '/owner/tenants',
        idempotencyKey: `booking-confirmed:owner:${result.booking.id}`,
      }),
      this.notifications.dispatch({
        userId: studentId,
        type: NotificationType.BOOKING_CONFIRMED,
        title: 'Your booking is confirmed',
        body: `Your stay at ${result.title} is confirmed. View your tenancy and NestLedger records in My Stay.`,
        actionUrl: '/stays',
        idempotencyKey: `booking-confirmed:student:${result.booking.id}`,
      }),
    ]);

    return { booking: result.booking, tenancy: result.tenancy };
  }

  async listStudentTenancies(studentId: string) {
    return this.prisma.tenancy.findMany({
      where: { studentId },
      orderBy: { startDate: 'desc' },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            locality: true,
            pinCode: true,
            addressLine: true,
          },
        },
        room: { select: { id: true, name: true, occupancyType: true } },
        owner: {
          select: {
            id: true,
            fullName: true,
            ownerProfile: { select: { displayName: true } },
          },
        },
        cancellations: { orderBy: { createdAt: 'desc' } },
        documents: {
          select: {
            id: true,
            title: true,
            documentType: true,
            originalName: true,
            createdAt: true,
          },
        },
        review: { select: { id: true, rating: true } },
      },
    });
  }

  async listOwnerTenancies(ownerId: string) {
    return this.prisma.tenancy.findMany({
      where: { ownerId, property: { isDemo: false } },
      orderBy: { startDate: 'desc' },
      include: {
        property: { select: { id: true, title: true, locality: true } },
        room: { select: { id: true, name: true, occupancyType: true } },
        student: { select: { id: true, fullName: true } },
        cancellations: { orderBy: { createdAt: 'desc' } },
        documents: {
          select: {
            id: true,
            title: true,
            documentType: true,
            originalName: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async getTenancyDetail(tenancyId: string, userId: string, role: UserRole) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            locality: true,
            pinCode: true,
            addressLine: true,
            houseRules: true,
          },
        },
        room: true,
        student: { select: { id: true, fullName: true } },
        owner: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            ownerProfile: {
              select: {
                displayName: true,
                allowPhoneDisclosureOnConfirmation: true,
              },
            },
          },
        },
        booking: { include: { terms: { orderBy: { version: 'desc' } } } },
        documents: {
          select: {
            id: true,
            title: true,
            documentType: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
        events: { orderBy: { createdAt: 'desc' } },
        cancellations: { orderBy: { createdAt: 'desc' } },
        review: true,
      },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (
      tenancy.studentId !== userId &&
      tenancy.ownerId !== userId &&
      role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException('Not authorized to view this tenancy');
    }

    const exposeOwnerPhone =
      tenancy.owner.ownerProfile?.allowPhoneDisclosureOnConfirmation === true;

    return {
      ...tenancy,
      owner: {
        id: tenancy.owner.id,
        fullName: tenancy.owner.fullName,
        displayName:
          tenancy.owner.ownerProfile?.displayName || tenancy.owner.fullName,
        phone: exposeOwnerPhone ? tenancy.owner.phone : null,
      },
    };
  }

  async recordMoveIn(ownerId: string, tenancyId: string) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.ownerId !== ownerId) {
      throw new ForbiddenException('Only the owner can record move-in');
    }
    if (tenancy.status !== TenancyStatus.SCHEDULED) {
      throw new BadRequestException('Only scheduled tenancies can move in');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tenancy.update({
        where: { id: tenancyId },
        data: { status: TenancyStatus.ACTIVE, actualMoveInAt: new Date() },
      });
      await tx.room.update({
        where: { id: tenancy.roomId },
        data: { status: RoomStatus.OCCUPIED },
      });
      await tx.tenancyEvent.create({
        data: {
          tenancyId,
          actorId: ownerId,
          eventType: 'MOVED_IN',
          details: {},
        },
      });
      await tx.tenantHistory.create({
        data: {
          tenancyId,
          studentId: tenancy.studentId,
          summary: 'Tenancy activated on move-in',
        },
      });
      return updated;
    });
  }

  async recordMoveOut(ownerId: string, tenancyId: string) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.ownerId !== ownerId) {
      throw new ForbiddenException('Only the owner can record move-out');
    }
    if (tenancy.status !== TenancyStatus.ACTIVE) {
      throw new BadRequestException('Only active tenancies can complete move-out');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tenancy.update({
        where: { id: tenancyId },
        data: { status: TenancyStatus.COMPLETED, actualMoveOutAt: new Date() },
      });
      await tx.booking.update({
        where: { id: tenancy.bookingId },
        data: { status: BookingStatus.COMPLETED },
      });
      await tx.room.update({
        where: { id: tenancy.roomId },
        data: { status: RoomStatus.AVAILABLE },
      });
      await tx.tenancyEvent.create({
        data: {
          tenancyId,
          actorId: ownerId,
          eventType: 'MOVED_OUT',
          details: {},
        },
      });
      await tx.tenantHistory.create({
        data: {
          tenancyId,
          studentId: tenancy.studentId,
          summary: 'Tenancy completed on move-out; financial ledger preserved',
        },
      });
      return updated;
    });
  }

  async submitCancellationRequest(
    userId: string,
    tenancyId: string,
    input: { proposedEndDate: string; reason: string },
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.studentId !== userId && tenancy.ownerId !== userId) {
      throw new ForbiddenException('Not authorized for this tenancy');
    }
    if (
      tenancy.status !== TenancyStatus.SCHEDULED &&
      tenancy.status !== TenancyStatus.ACTIVE
    ) {
      throw new BadRequestException('Tenancy is already completed or cancelled');
    }

    const req = await this.prisma.cancellationRequest.create({
      data: {
        bookingId: tenancy.bookingId,
        tenancyId: tenancy.id,
        requestedById: userId,
        proposedEndDate: toUtcDateOnly(input.proposedEndDate),
        reason: input.reason,
        status: CancellationStatus.PENDING,
      },
    });

    const otherUserId =
      userId === tenancy.studentId ? tenancy.ownerId : tenancy.studentId;
    await this.notifications.dispatch({
      userId: otherUserId,
      type: NotificationType.RENTAL_REQUEST_STATUS,
      title: 'Cancellation / early move-out request',
      body: `A cancellation request was submitted for tenancy ${tenancy.id.slice(0, 8)} with proposed date ${input.proposedEndDate}.`,
      actionUrl: userId === tenancy.studentId ? '/owner/tenants' : '/stays',
      idempotencyKey: `cancel-req:${req.id}`,
    });

    return req;
  }

  async respondToCancellation(
    userId: string,
    cancellationId: string,
    input: { decision: 'AGREE' | 'DECLINE' | 'DISPUTE'; responseNote?: string },
  ) {
    const cr = await this.prisma.cancellationRequest.findUnique({
      where: { id: cancellationId },
      include: { booking: true, tenancy: true },
    });
    if (!cr) throw new NotFoundException('Cancellation request not found');
    if (cr.requestedById === userId) {
      throw new ForbiddenException(
        'A unilateral cancellation request cannot be agreed by the requester alone',
      );
    }
    if (cr.booking.studentId !== userId && cr.booking.ownerId !== userId) {
      throw new ForbiddenException('Not authorized to respond');
    }
    if (cr.status !== CancellationStatus.PENDING) {
      throw new BadRequestException('Cancellation request already resolved');
    }

    const nextStatus =
      input.decision === 'AGREE'
        ? CancellationStatus.AGREED
        : input.decision === 'DECLINE'
          ? CancellationStatus.DECLINED
          : CancellationStatus.DISPUTED;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.cancellationRequest.update({
        where: { id: cancellationId },
        data: {
          status: nextStatus,
          respondedById: userId,
          responseNote: input.responseNote ?? null,
          respondedAt: new Date(),
        },
      });

      if (nextStatus === CancellationStatus.AGREED) {
        const now = new Date();
        await tx.booking.update({
          where: { id: cr.bookingId },
          data: { status: BookingStatus.CANCELLED, cancelledAt: now },
        });
        if (cr.tenancyId) {
          await tx.tenancy.update({
            where: { id: cr.tenancyId },
            data: { status: TenancyStatus.CANCELLED, actualMoveOutAt: now },
          });
          await tx.tenancyEvent.create({
            data: {
              tenancyId: cr.tenancyId,
              actorId: userId,
              eventType: 'TENANCY_CANCELLED_MUTUALLY',
              details: { cancellationId },
            },
          });
        }
        await tx.room.update({
          where: { id: cr.booking.roomId },
          data: { status: RoomStatus.AVAILABLE },
        });
      }

      await this.audit.log(
        {
          actorId: userId,
          action: 'CANCELLATION_RESPONSE',
          entityType: 'CancellationRequest',
          entityId: cancellationId,
          metadata: { decision: input.decision },
        },
        tx,
      );

      return updated;
    });
  }

  async requestExtension(
    userId: string,
    tenancyId: string,
    input: { newEndDate: string; monthlyRentInr?: number; note?: string },
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.ownerId !== userId && tenancy.studentId !== userId) {
      throw new ForbiddenException('Not authorized');
    }

    const newEnd = toUtcDateOnly(input.newEndDate);
    if (newEnd <= tenancy.endDate) {
      throw new BadRequestException('Extension end date must be after current end date');
    }

    const conflicting = await this.prisma.booking.findMany({
      where: {
        roomId: tenancy.roomId,
        id: { not: tenancy.bookingId },
        status: BookingStatus.CONFIRMED,
      },
    });
    for (const b of conflicting) {
      if (doIntervalsOverlap(tenancy.endDate, newEnd, b.startDate, b.endDate)) {
        throw new ConflictException(
          'Cannot extend tenancy because another booking overlaps the extended dates',
        );
      }
    }

    // Record as a TenancyEvent pending/applied if owner executes after check
    return this.prisma.tenancyEvent.create({
      data: {
        tenancyId,
        actorId: userId,
        eventType: 'EXTENSION_PROPOSED',
        details: {
          newEndDate: input.newEndDate,
          monthlyRentInr: input.monthlyRentInr ?? Number(tenancy.monthlyRentInr),
          note: input.note ?? null,
        },
      },
    });
  }

  async uploadTenancyDocument(
    userId: string,
    tenancyId: string,
    file: Express.Multer.File,
    title: string,
    documentType: string,
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (tenancy.ownerId !== userId && tenancy.studentId !== userId) {
      throw new ForbiddenException('Not authorized to upload to this tenancy');
    }

    const saved = await this.storage.saveValidatedUpload({
      buffer: file.buffer,
      declaredMime: file.mimetype,
      originalName: file.originalname,
      visibility: 'private',
      folder: `tenancy-docs/${tenancyId}`,
      maxBytes: 8 * 1024 * 1024,
    });

    return this.prisma.tenancyDocument.create({
      data: {
        tenancyId,
        uploadedById: userId,
        title: title.slice(0, 150),
        documentType: documentType.slice(0, 50),
        originalName: file.originalname.slice(0, 190),
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        storageKey: saved.storageKey,
      },
    });
  }

  async expireStaleAcceptances(): Promise<number> {
    const stale = await this.prisma.rentalRequest.findMany({
      where: {
        status: RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
        ownerAcceptExpiresAt: { lte: new Date() },
      },
    });
    if (stale.length === 0) return 0;

    for (const req of stale) {
      await this.prisma.$transaction(async (tx) => {
        const res = await tx.rentalRequest.updateMany({
          where: {
            id: req.id,
            status: RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
          },
          data: { status: RentalRequestStatus.EXPIRED },
        });
        if (res.count > 0) {
          await tx.requestHistory.create({
            data: {
              rentalRequestId: req.id,
              actorId: req.studentId,
              previousStatus: RentalRequestStatus.AWAITING_STUDENT_CONFIRMATION,
              newStatus: RentalRequestStatus.EXPIRED,
              reason: 'Offer expired automatically due to student non-response',
            },
          });
        }
      });
    }

    return stale.length;
  }

  private async assertOwnerRequest(ownerId: string, requestId: string) {
    const req = await this.prisma.rentalRequest.findUnique({
      where: { id: requestId },
      include: { property: true },
    });
    if (!req) throw new NotFoundException('Rental request not found');
    if (req.property.ownerId !== ownerId) {
      throw new ForbiddenException('You do not own this property');
    }
    return req;
  }
}
