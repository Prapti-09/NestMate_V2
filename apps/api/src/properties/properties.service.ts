import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountStatus,
  BookingStatus,
  FurnishingType,
  NotificationType,
  OccupancyType,
  Prisma,
  PropertyStatus,
  PropertyType,
  RentDueStatus,
  RentalOfferType,
  RoomStatus,
  TenancyStatus,
  VerificationStatus,
} from '@prisma/client';
import { doIntervalsOverlap, toUtcDateOnly } from '@nestmate/shared';
import * as crypto from 'node:crypto';
import { MapAdapter } from '../adapters/map.adapter';
import { StorageAdapter } from '../adapters/storage.adapter';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapAdapter: MapAdapter,
    private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  listLocalities() {
    return this.mapAdapter.listConfiguredLocalities();
  }

  listAmenities() {
    return this.prisma.amenity.findMany({
      orderBy: [{ category: 'asc' }, { label: 'asc' }],
    });
  }

  async searchPublicProperties(query: {
    q?: string;
    locality?: string;
    pinCode?: string;
    propertyType?: PropertyType;
    occupancy?: OccupancyType;
    furnishing?: FurnishingType;
    minRent?: number;
    maxRent?: number;
    amenityCodes?: string[];
    moveInDate?: string;
    minStayMonths?: number;
    includeDemo?: boolean;
    demoOnly?: boolean;
    sort?: 'newest' | 'rent_asc' | 'rent_desc';
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(40, Math.max(1, query.pageSize ?? 12));

    const where: Prisma.PropertyWhereInput = {
      status: PropertyStatus.APPROVED,
      archivedAt: null,
      owner: { status: AccountStatus.ACTIVE },
    };

    if (query.demoOnly) {
      where.isDemo = true;
    } else if (!query.includeDemo) {
      where.isDemo = false;
    }

    if (query.locality) {
      where.locality = { equals: query.locality };
    }
    if (query.pinCode) {
      where.pinCode = query.pinCode;
    }
    if (query.propertyType) {
      where.propertyType = query.propertyType;
    }
    if (query.furnishing) {
      where.furnishing = query.furnishing;
    }
    if (query.minStayMonths !== undefined) {
      where.minimumStayMonths = { lte: query.minStayMonths };
    }
    if (query.q) {
      where.OR = [
        { title: { contains: query.q } },
        { locality: { contains: query.q } },
        { pinCode: { contains: query.q } },
        { description: { contains: query.q } },
      ];
    }
    if (query.amenityCodes && query.amenityCodes.length > 0) {
      where.AND = query.amenityCodes.map((code) => ({
        amenities: { some: { amenity: { code } } },
      }));
    }

    const roomSomeFilter: Prisma.RoomWhereInput = {
      archivedAt: null,
      status: { not: RoomStatus.ARCHIVED },
    };
    if (query.occupancy) {
      roomSomeFilter.occupancyType = query.occupancy;
    }
    if (query.minRent !== undefined || query.maxRent !== undefined) {
      roomSomeFilter.monthlyRentInr = {
        ...(query.minRent !== undefined ? { gte: query.minRent } : {}),
        ...(query.maxRent !== undefined ? { lte: query.maxRent } : {}),
      };
    }
    where.rooms = { some: roomSomeFilter };

    const allMatches = await this.prisma.property.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            emailVerifiedAt: true,
            phoneVerifiedAt: true,
            ownerProfile: {
              select: {
                displayName: true,
                verificationStatus: true,
                verifiedAt: true,
              },
            },
          },
        },
        images: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
        amenities: { include: { amenity: true } },
        rooms: {
          where: { archivedAt: null, status: { not: RoomStatus.ARCHIVED } },
          include: {
            bookings: {
              where: { status: BookingStatus.CONFIRMED },
              select: { startDate: true, endDate: true },
            },
            blockouts: {
              select: { startDate: true, endDate: true },
            },
          },
        },
        reviews: {
          where: { status: 'PUBLISHED' },
          select: { rating: true },
        },
      },
    });

    const requestedStart = query.moveInDate
      ? toUtcDateOnly(query.moveInDate)
      : null;

    const mapped = allMatches
      .map((prop) => {
        const roomsWithAvail = prop.rooms.map((room) => {
          const isAvailableForMoveIn = requestedStart
            ? this.isRoomAvailableOnDate(room, requestedStart)
            : room.status === RoomStatus.AVAILABLE;
          return {
            id: room.id,
            name: room.name,
            isWholePropertyUnit: room.isWholePropertyUnit,
            occupancyType: room.occupancyType,
            capacity: room.capacity,
            monthlyRentInr: Number(room.monthlyRentInr),
            securityDepositInr: Number(room.securityDepositInr),
            currency: room.currency,
            furnishing: room.furnishing,
            status: room.status,
            isAvailableForMoveIn,
          };
        });

        const rents = roomsWithAvail.map((r) => r.monthlyRentInr);
        const minRentInr = rents.length > 0 ? Math.min(...rents) : 0;
        const maxRentInr = rents.length > 0 ? Math.max(...rents) : 0;
        const availableRoomsCount = roomsWithAvail.filter(
          (r) => r.isAvailableForMoveIn && r.status === RoomStatus.AVAILABLE,
        ).length;
        const ratingCount = prop.reviews.length;
        const avgRating =
          ratingCount > 0
            ? Number(
                (
                  prop.reviews.reduce((sum, r) => sum + r.rating, 0) /
                  ratingCount
                ).toFixed(1),
              )
            : null;

        return {
          id: prop.id,
          title: prop.title,
          slug: prop.slug,
          propertyType: prop.propertyType,
          rentalOfferType: prop.rentalOfferType,
          locality: prop.locality,
          pinCode: prop.pinCode,
          furnishing: prop.furnishing,
          minimumStayMonths: prop.minimumStayMonths,
          status: prop.status,
          isDemo: prop.isDemo,
          demoLabel: prop.isDemo
            ? 'Sample listing — not available for real booking'
            : null,
          isLocationApprox: prop.isLocationApprox,
          minRentInr,
          maxRentInr,
          availableRoomsCount,
          totalRoomsCount: roomsWithAvail.length,
          occupancyTypes: Array.from(
            new Set(roomsWithAvail.map((r) => r.occupancyType)),
          ),
          coverImageUrl: prop.images[0]?.publicUrl ?? null,
          amenities: prop.amenities.map((a) => a.amenity),
          ownerSummary: {
            displayName: prop.owner.ownerProfile?.displayName || prop.owner.fullName,
            verificationStatus:
              prop.owner.ownerProfile?.verificationStatus ??
              VerificationStatus.UNSUBMITTED,
            verificationSummary: prop.isDemo
              ? 'Sample demo owner profile'
              : prop.owner.ownerProfile?.verificationStatus ===
                  VerificationStatus.VERIFIED
                ? 'Identity, email, mobile and ownership/authorisation documents reviewed by NestMate Admin (does not guarantee property quality or legal title)'
                : 'Owner verification pending',
          },
          ratingSummary: { avgRating, count: ratingCount },
          publishedAt: prop.publishedAt,
        };
      })
      .filter((p) => {
        if (query.moveInDate && p.availableRoomsCount === 0) return false;
        return true;
      });

    if (query.sort === 'rent_asc') {
      mapped.sort((a, b) => a.minRentInr - b.minRentInr);
    } else if (query.sort === 'rent_desc') {
      mapped.sort((a, b) => b.minRentInr - a.minRentInr);
    }

    const total = mapped.length;
    const startIdx = (page - 1) * pageSize;
    const items = mapped.slice(startIdx, startIdx + pageSize);

    return {
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  async getPublicPropertyDetail(id: string) {
    const prop = await this.prisma.property.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
        status: PropertyStatus.APPROVED,
        archivedAt: null,
      },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            ownerProfile: {
              select: {
                displayName: true,
                bio: true,
                verificationStatus: true,
                verifiedAt: true,
              },
            },
          },
        },
        images: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
        amenities: { include: { amenity: true } },
        rooms: {
          where: { archivedAt: null, status: { not: RoomStatus.ARCHIVED } },
          include: {
            amenities: { include: { amenity: true } },
            bookings: {
              where: { status: BookingStatus.CONFIRMED },
              select: { startDate: true, endDate: true },
            },
            blockouts: {
              select: { startDate: true, endDate: true },
            },
          },
          orderBy: { monthlyRentInr: 'asc' },
        },
        reviews: {
          where: { status: 'PUBLISHED' },
          orderBy: { createdAt: 'desc' },
          include: {
            student: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    if (!prop) {
      throw new NotFoundException('Approved property listing not found');
    }

    return {
      id: prop.id,
      title: prop.title,
      slug: prop.slug,
      description: prop.description,
      propertyType: prop.propertyType,
      rentalOfferType: prop.rentalOfferType,
      locality: prop.locality,
      pinCode: prop.pinCode,
      addressDisclosurePolicy: prop.addressDisclosurePolicy,
      disclosedAddress:
        prop.addressDisclosurePolicy === 'LOCALITY_ONLY_PUBLIC'
          ? `${prop.locality}, Mumbai ${prop.pinCode} (Exact street address disclosed after booking confirmation)`
          : prop.addressLine,
      latitude: prop.latitude ? Number(prop.latitude) : null,
      longitude: prop.longitude ? Number(prop.longitude) : null,
      isLocationApprox: prop.isLocationApprox,
      furnishing: prop.furnishing,
      minimumStayMonths: prop.minimumStayMonths,
      houseRules: prop.houseRules,
      status: prop.status,
      isDemo: prop.isDemo,
      demoLabel: prop.isDemo
        ? 'Sample listing — not available for real booking'
        : null,
      publishedAt: prop.publishedAt,
      images: prop.images,
      amenities: prop.amenities.map((a) => a.amenity),
      rooms: prop.rooms.map((r) => ({
        id: r.id,
        name: r.name,
        isWholePropertyUnit: r.isWholePropertyUnit,
        occupancyType: r.occupancyType,
        capacity: r.capacity,
        monthlyRentInr: Number(r.monthlyRentInr),
        securityDepositInr: Number(r.securityDepositInr),
        currency: r.currency,
        furnishing: r.furnishing,
        status: r.status,
        description: r.description,
        amenities: r.amenities.map((a) => a.amenity),
        reservedRanges: [
          ...r.bookings.map((b) => ({
            startDate: b.startDate.toISOString().slice(0, 10),
            endDate: b.endDate.toISOString().slice(0, 10),
            type: 'BOOKED',
          })),
          ...r.blockouts.map((b) => ({
            startDate: b.startDate.toISOString().slice(0, 10),
            endDate: b.endDate.toISOString().slice(0, 10),
            type: 'BLOCKOUT',
          })),
        ],
      })),
      ownerSummary: {
        id: prop.owner.id,
        displayName: prop.owner.ownerProfile?.displayName || prop.owner.fullName,
        bio: prop.owner.ownerProfile?.bio ?? null,
        verificationStatus:
          prop.owner.ownerProfile?.verificationStatus ??
          VerificationStatus.UNSUBMITTED,
        verificationExplanation: prop.isDemo
          ? 'Sample demo owner — real requests disabled'
          : prop.owner.ownerProfile?.verificationStatus ===
              VerificationStatus.VERIFIED
            ? 'Verified Owner: Email, mobile number, and identity + ownership/authorisation documents were checked by NestMate Admin. Verification does not imply an in-person inspection or legal title guarantee.'
            : 'Owner verification has not been completed',
      },
      reviews: prop.reviews.map((rev) => ({
        id: rev.id,
        rating: rev.rating,
        title: rev.title,
        comment: rev.comment,
        authorName: rev.student.fullName,
        createdAt: rev.createdAt,
      })),
    };
  }

  async getPublicPropertyRooms(id: string) {
    const detail = await this.getPublicPropertyDetail(id);
    return detail.rooms;
  }

  async listSavedProperties(studentId: string) {
    const rows = await this.prisma.savedProperty.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: {
        property: {
          include: {
            images: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }], take: 1 },
            rooms: {
              where: { archivedAt: null },
              select: { monthlyRentInr: true },
            },
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      propertyId: row.propertyId,
      savedAt: row.createdAt,
      property: {
        id: row.property.id,
        title: row.property.title,
        locality: row.property.locality,
        pinCode: row.property.pinCode,
        propertyType: row.property.propertyType,
        status: row.property.status,
        isDemo: row.property.isDemo,
        coverImageUrl: row.property.images[0]?.publicUrl ?? null,
        minRentInr:
          row.property.rooms.length > 0
            ? Math.min(...row.property.rooms.map((r) => Number(r.monthlyRentInr)))
            : 0,
      },
    }));
  }

  async saveProperty(studentId: string, propertyId: string) {
    const prop = await this.prisma.property.findFirst({
      where: { id: propertyId, status: PropertyStatus.APPROVED, archivedAt: null },
    });
    if (!prop) throw new NotFoundException('Property not found');
    return this.prisma.savedProperty.upsert({
      where: { studentId_propertyId: { studentId, propertyId } },
      create: { studentId, propertyId },
      update: {},
    });
  }

  async unsaveProperty(studentId: string, propertyId: string) {
    await this.prisma.savedProperty.deleteMany({
      where: { studentId, propertyId },
    });
    return { ok: true };
  }

  async getOwnerOverview(ownerId: string) {
    const [properties, activeTenancies, allDues, deposits, bills] =
      await Promise.all([
        this.prisma.property.findMany({
          where: { ownerId, isDemo: false, archivedAt: null },
          include: {
            rooms: { where: { archivedAt: null } },
          },
        }),
        this.prisma.tenancy.findMany({
          where: {
            ownerId,
            property: { isDemo: false },
            status: { in: [TenancyStatus.ACTIVE, TenancyStatus.SCHEDULED] },
          },
          select: {
            id: true,
            status: true,
            endDate: true,
            monthlyRentInr: true,
          },
        }),
        this.prisma.rentDue.findMany({
          where: {
            tenancy: { ownerId, property: { isDemo: false } },
          },
        }),
        this.prisma.securityDeposit.findMany({
          where: {
            tenancy: { ownerId, property: { isDemo: false } },
          },
        }),
        this.prisma.utilityBill.findMany({
          where: {
            property: { ownerId, isDemo: false },
          },
        }),
      ]);

    const rooms = properties.flatMap((p) => p.rooms);
    const availableRooms = rooms.filter((r) => r.status === RoomStatus.AVAILABLE).length;
    const occupiedRooms = rooms.filter((r) => r.status === RoomStatus.OCCUPIED).length;
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const upcomingVacancies = activeTenancies.filter(
      (t) => t.endDate >= now && t.endDate <= in30Days,
    ).length;

    const expectedRentInr = allDues
      .filter((d) => d.status !== RentDueStatus.WAIVED)
      .reduce((sum, d) => sum + Number(d.adjustedAmountInr), 0);
    const receivedRentInr = allDues.reduce(
      (sum, d) => sum + Number(d.paidAmountInr),
      0,
    );
    const pendingDuesInr = Math.max(0, expectedRentInr - receivedRentInr);
    const depositHeldInr = deposits.reduce((sum, d) => sum + Number(d.heldInr), 0);
    const recordedUtilityExpensesInr = bills.reduce(
      (sum, b) => sum + Number(b.totalAmountInr),
      0,
    );

    return {
      totalProperties: properties.length,
      rentableRooms: rooms.length,
      availableRooms,
      occupiedRooms,
      activeTenancies: activeTenancies.filter((t) => t.status === TenancyStatus.ACTIVE)
        .length,
      upcomingVacancies,
      financials: {
        currency: 'INR',
        expectedRentInr: Number(expectedRentInr.toFixed(2)),
        receivedRentInr: Number(receivedRentInr.toFixed(2)),
        pendingDuesInr: Number(pendingDuesInr.toFixed(2)),
        depositHeldInr: Number(depositHeldInr.toFixed(2)),
        recordedUtilityExpensesInr: Number(recordedUtilityExpensesInr.toFixed(2)),
      },
    };
  }

  async listOwnerProperties(ownerId: string) {
    return this.prisma.property.findMany({
      where: { ownerId, isDemo: false },
      orderBy: { updatedAt: 'desc' },
      include: {
        rooms: {
          where: { archivedAt: null },
          include: {
            blockouts: true,
            amenities: { include: { amenity: true } },
          },
        },
        images: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
        amenities: { include: { amenity: true } },
        verifications: { orderBy: { createdAt: 'desc' }, take: 3 },
      },
    });
  }

  async createOwnerProperty(
    ownerId: string,
    input: {
      title: string;
      description: string;
      propertyType: PropertyType;
      rentalOfferType: RentalOfferType;
      locality: string;
      pinCode: string;
      addressLine: string;
      addressDisclosurePolicy: 'LOCALITY_ONLY_PUBLIC' | 'FULL_AFTER_CONFIRMATION';
      latitude?: number;
      longitude?: number;
      furnishing: FurnishingType;
      minimumStayMonths: number;
      houseRules?: string;
      amenityCodes: string[];
    },
  ) {
    const loc = this.mapAdapter.resolveLocality(input.locality);
    const coords = this.mapAdapter.validateCoordinates(
      input.latitude,
      input.longitude,
    );
    const slugBase = input.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120);
    const slug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;

    const amenities = input.amenityCodes.length
      ? await this.prisma.amenity.findMany({
          where: { code: { in: input.amenityCodes } },
        })
      : [];

    const created = await this.prisma.property.create({
      data: {
        ownerId,
        title: input.title,
        slug,
        description: input.description,
        propertyType: input.propertyType,
        rentalOfferType: input.rentalOfferType,
        locality: loc.name,
        pinCode: input.pinCode,
        addressLine: input.addressLine,
        addressDisclosurePolicy: input.addressDisclosurePolicy,
        latitude: coords.latitude ?? loc.approxLat,
        longitude: coords.longitude ?? loc.approxLng,
        isLocationApprox: coords.latitude === null,
        furnishing: input.furnishing,
        minimumStayMonths: input.minimumStayMonths,
        houseRules: input.houseRules ?? null,
        status: PropertyStatus.DRAFT,
        amenities: {
          create: amenities.map((a) => ({ amenityId: a.id })),
        },
      },
      include: {
        rooms: true,
        images: true,
        amenities: { include: { amenity: true } },
      },
    });

    await this.audit.log({
      actorId: ownerId,
      action: 'PROPERTY_CREATED',
      entityType: 'Property',
      entityId: created.id,
    });

    return created;
  }

  async updateOwnerProperty(
    ownerId: string,
    propertyId: string,
    input: Partial<{
      title: string;
      description: string;
      propertyType: PropertyType;
      rentalOfferType: RentalOfferType;
      locality: string;
      pinCode: string;
      addressLine: string;
      addressDisclosurePolicy: 'LOCALITY_ONLY_PUBLIC' | 'FULL_AFTER_CONFIRMATION';
      latitude?: number;
      longitude?: number;
      furnishing: FurnishingType;
      minimumStayMonths: number;
      houseRules?: string;
      amenityCodes: string[];
    }>,
  ) {
    const existing = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId, isDemo: false },
    });
    if (!existing) throw new NotFoundException('Property not found for owner');
    if (existing.status === PropertyStatus.ARCHIVED) {
      throw new BadRequestException('Archived properties cannot be edited');
    }

    let localityName = existing.locality;
    if (input.locality) {
      localityName = this.mapAdapter.resolveLocality(input.locality).name;
    }

    const coords =
      input.latitude !== undefined || input.longitude !== undefined
        ? this.mapAdapter.validateCoordinates(input.latitude, input.longitude)
        : null;

    const isMaterialChange =
      existing.status === PropertyStatus.APPROVED &&
      (input.title !== undefined ||
        input.addressLine !== undefined ||
        input.locality !== undefined ||
        input.pinCode !== undefined ||
        input.propertyType !== undefined ||
        input.rentalOfferType !== undefined);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.amenityCodes !== undefined) {
        await tx.propertyAmenity.deleteMany({ where: { propertyId } });
        const amenities = input.amenityCodes.length
          ? await tx.amenity.findMany({
              where: { code: { in: input.amenityCodes } },
            })
          : [];
        if (amenities.length > 0) {
          await tx.propertyAmenity.createMany({
            data: amenities.map((a) => ({ propertyId, amenityId: a.id })),
          });
        }
      }

      const nextStatus = isMaterialChange
        ? PropertyStatus.PENDING_REVIEW
        : existing.status;

      const prop = await tx.property.update({
        where: { id: propertyId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.propertyType !== undefined ? { propertyType: input.propertyType } : {}),
          ...(input.rentalOfferType !== undefined
            ? { rentalOfferType: input.rentalOfferType }
            : {}),
          locality: localityName,
          ...(input.pinCode !== undefined ? { pinCode: input.pinCode } : {}),
          ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
          ...(input.addressDisclosurePolicy !== undefined
            ? { addressDisclosurePolicy: input.addressDisclosurePolicy }
            : {}),
          ...(coords
            ? {
                latitude: coords.latitude,
                longitude: coords.longitude,
                isLocationApprox: coords.isApprox,
              }
            : {}),
          ...(input.furnishing !== undefined ? { furnishing: input.furnishing } : {}),
          ...(input.minimumStayMonths !== undefined
            ? { minimumStayMonths: input.minimumStayMonths }
            : {}),
          ...(input.houseRules !== undefined ? { houseRules: input.houseRules } : {}),
          status: nextStatus,
        },
        include: {
          rooms: { where: { archivedAt: null } },
          images: true,
          amenities: { include: { amenity: true } },
        },
      });

      if (isMaterialChange) {
        const verifCount = await tx.propertyVerification.count({
          where: { propertyId },
        });
        await tx.propertyVerification.create({
          data: {
            propertyId,
            status: PropertyStatus.PENDING_REVIEW,
            submissionNote: 'Re-review triggered by material edit to approved listing',
            version: verifCount + 1,
          },
        });
      }

      return prop;
    });

    await this.audit.log({
      actorId: ownerId,
      action: 'PROPERTY_UPDATED',
      entityType: 'Property',
      entityId: propertyId,
      metadata: { triggeredReReview: isMaterialChange },
    });

    return updated;
  }

  async submitPropertyForReview(ownerId: string, propertyId: string, note?: string) {
    const owner = await this.prisma.user.findUnique({
      where: { id: ownerId },
      include: { ownerProfile: true },
    });
    if (!owner) throw new NotFoundException('Owner not found');

    const missingOwnerChecks: string[] = [];
    if (!owner.emailVerifiedAt) missingOwnerChecks.push('email verification');
    if (!owner.phoneVerifiedAt) missingOwnerChecks.push('mobile verification');
    if (
      owner.ownerProfile?.verificationStatus !== VerificationStatus.VERIFIED
    ) {
      missingOwnerChecks.push('admin owner verification');
    }

    if (missingOwnerChecks.length > 0) {
      throw new ForbiddenException({
        code: 'OWNER_NOT_VERIFIED',
        message: `Incomplete verification. Complete ${missingOwnerChecks.join(', ')} before submitting a listing for review.`,
      });
    }

    const prop = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId, isDemo: false },
      include: {
        rooms: { where: { archivedAt: null } },
        images: true,
      },
    });
    if (!prop) throw new NotFoundException('Property not found');

    if (
      prop.status !== PropertyStatus.DRAFT &&
      prop.status !== PropertyStatus.CHANGES_REQUESTED &&
      prop.status !== PropertyStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Property in status ${prop.status} cannot be submitted for review`,
      );
    }

    if (prop.rooms.length === 0) {
      throw new BadRequestException(
        'Add at least one rentable room or whole-property unit before submitting',
      );
    }

    const verifCount = await this.prisma.propertyVerification.count({
      where: { propertyId },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.property.update({
        where: { id: propertyId },
        data: { status: PropertyStatus.PENDING_REVIEW },
      });

      const pv = await tx.propertyVerification.create({
        data: {
          propertyId,
          status: PropertyStatus.PENDING_REVIEW,
          submissionNote: note ?? null,
          version: verifCount + 1,
        },
      });

      await tx.verificationEvent.create({
        data: {
          propertyVerificationId: pv.id,
          actorId: ownerId,
          previousStatus: prop.status,
          newStatus: PropertyStatus.PENDING_REVIEW,
          note: note ?? 'Submitted for admin review',
        },
      });

      return next;
    });

    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN', status: AccountStatus.ACTIVE },
    });
    if (admin) {
      await this.notifications.dispatch({
        userId: admin.id,
        type: NotificationType.LISTING_DECISION,
        title: 'Property listing submitted for review',
        body: `"${prop.title}" in ${prop.locality} is awaiting manual review.`,
        actionUrl: '/admin/listings',
        idempotencyKey: `prop-submit:${propertyId}:${verifCount + 1}`,
      });
    }

    return updated;
  }

  async archiveOwnerProperty(ownerId: string, propertyId: string) {
    const prop = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId, isDemo: false },
    });
    if (!prop) throw new NotFoundException('Property not found');

    const activeTenancies = await this.prisma.tenancy.count({
      where: {
        propertyId,
        status: { in: [TenancyStatus.SCHEDULED, TenancyStatus.ACTIVE] },
      },
    });
    if (activeTenancies > 0) {
      throw new BadRequestException(
        'Cannot archive a property with active or scheduled tenancies. Complete or cancel tenancies first.',
      );
    }

    const now = new Date();
    const archived = await this.prisma.$transaction(async (tx) => {
      await tx.room.updateMany({
        where: { propertyId },
        data: { status: RoomStatus.ARCHIVED, archivedAt: now },
      });
      return tx.property.update({
        where: { id: propertyId },
        data: { status: PropertyStatus.ARCHIVED, archivedAt: now },
      });
    });

    await this.audit.log({
      actorId: ownerId,
      action: 'PROPERTY_ARCHIVED',
      entityType: 'Property',
      entityId: propertyId,
    });

    return archived;
  }

  async uploadPropertyImage(
    ownerId: string,
    propertyId: string,
    file: Express.Multer.File,
    caption?: string,
    isCover?: boolean,
  ) {
    const prop = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId, isDemo: false },
      include: { images: true },
    });
    if (!prop) throw new NotFoundException('Property not found');

    const stored = await this.storage.saveValidatedUpload({
      buffer: file.buffer,
      declaredMime: file.mimetype,
      originalName: file.originalname,
      visibility: 'public',
      folder: `properties/${propertyId}`,
      maxBytes: 5 * 1024 * 1024,
    });

    const image = await this.prisma.$transaction(async (tx) => {
      if (isCover) {
        await tx.propertyImage.updateMany({
          where: { propertyId },
          data: { isCover: false },
        });
      }
      return tx.propertyImage.create({
        data: {
          propertyId,
          storageKey: stored.storageKey,
          publicUrl: stored.publicUrl || '',
          caption: caption?.slice(0, 150) ?? null,
          sortOrder: prop.images.length,
          isCover: isCover ?? prop.images.length === 0,
        },
      });
    });

    return image;
  }

  async createRoom(
    ownerId: string,
    propertyId: string,
    input: {
      name: string;
      isWholePropertyUnit: boolean;
      occupancyType: OccupancyType;
      capacity: number;
      monthlyRentInr: number;
      securityDepositInr: number;
      furnishing: FurnishingType;
      status: RoomStatus;
      description?: string;
      amenityCodes: string[];
    },
  ) {
    const prop = await this.prisma.property.findFirst({
      where: { id: propertyId, ownerId, isDemo: false },
    });
    if (!prop) throw new NotFoundException('Property not found');

    const amenities = input.amenityCodes.length
      ? await this.prisma.amenity.findMany({
          where: { code: { in: input.amenityCodes } },
        })
      : [];

    return this.prisma.room.create({
      data: {
        propertyId,
        name: input.name,
        isWholePropertyUnit: input.isWholePropertyUnit,
        occupancyType: input.occupancyType,
        capacity: input.capacity,
        monthlyRentInr: input.monthlyRentInr,
        securityDepositInr: input.securityDepositInr,
        furnishing: input.furnishing,
        status: input.status,
        description: input.description ?? null,
        amenities: {
          create: amenities.map((a) => ({ amenityId: a.id })),
        },
      },
      include: { amenities: { include: { amenity: true } } },
    });
  }

  async updateRoom(
    ownerId: string,
    roomId: string,
    input: Partial<{
      name: string;
      isWholePropertyUnit: boolean;
      occupancyType: OccupancyType;
      capacity: number;
      monthlyRentInr: number;
      securityDepositInr: number;
      furnishing: FurnishingType;
      status: RoomStatus;
      description?: string;
      amenityCodes: string[];
    }>,
  ) {
    const room = await this.prisma.room.findFirst({
      where: { id: roomId, property: { ownerId, isDemo: false } },
    });
    if (!room) throw new NotFoundException('Room not found for owner');

    return this.prisma.$transaction(async (tx) => {
      if (input.amenityCodes !== undefined) {
        await tx.roomAmenity.deleteMany({ where: { roomId } });
        const amenities = input.amenityCodes.length
          ? await tx.amenity.findMany({
              where: { code: { in: input.amenityCodes } },
            })
          : [];
        if (amenities.length > 0) {
          await tx.roomAmenity.createMany({
            data: amenities.map((a) => ({ roomId, amenityId: a.id })),
          });
        }
      }

      return tx.room.update({
        where: { id: roomId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isWholePropertyUnit !== undefined
            ? { isWholePropertyUnit: input.isWholePropertyUnit }
            : {}),
          ...(input.occupancyType !== undefined
            ? { occupancyType: input.occupancyType }
            : {}),
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
          ...(input.monthlyRentInr !== undefined
            ? { monthlyRentInr: input.monthlyRentInr }
            : {}),
          ...(input.securityDepositInr !== undefined
            ? { securityDepositInr: input.securityDepositInr }
            : {}),
          ...(input.furnishing !== undefined ? { furnishing: input.furnishing } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        include: { amenities: { include: { amenity: true } } },
      });
    });
  }

  async addRoomBlockout(
    ownerId: string,
    roomId: string,
    input: { startDate: string; endDate: string; reason: string },
  ) {
    const room = await this.prisma.room.findFirst({
      where: { id: roomId, property: { ownerId, isDemo: false } },
      include: {
        bookings: { where: { status: BookingStatus.CONFIRMED } },
      },
    });
    if (!room) throw new NotFoundException('Room not found');

    const start = toUtcDateOnly(input.startDate);
    const end = toUtcDateOnly(input.endDate);
    if (end <= start) {
      throw new BadRequestException('Blockout end date must be after start date');
    }

    for (const b of room.bookings) {
      if (doIntervalsOverlap(start, end, b.startDate, b.endDate)) {
        throw new BadRequestException(
          'Blockout overlaps an existing confirmed booking',
        );
      }
    }

    return this.prisma.roomBlockout.create({
      data: {
        roomId,
        startDate: start,
        endDate: end,
        reason: input.reason,
        createdBy: ownerId,
      },
    });
  }

  private isRoomAvailableOnDate(
    room: {
      status: RoomStatus;
      bookings: Array<{ startDate: Date; endDate: Date }>;
      blockouts: Array<{ startDate: Date; endDate: Date }>;
    },
    targetDate: Date,
  ): boolean {
    if (room.status === RoomStatus.MAINTENANCE || room.status === RoomStatus.ARCHIVED) {
      return false;
    }
    const nextDay = new Date(targetDate.getTime() + 24 * 60 * 60 * 1000);
    for (const b of room.bookings) {
      if (doIntervalsOverlap(targetDate, nextDay, b.startDate, b.endDate)) {
        return false;
      }
    }
    for (const bl of room.blockouts) {
      if (doIntervalsOverlap(targetDate, nextDay, bl.startDate, bl.endDate)) {
        return false;
      }
    }
    return true;
  }
}
