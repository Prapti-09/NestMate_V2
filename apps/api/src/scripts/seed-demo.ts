import {
  FurnishingType,
  OccupancyType,
  PrismaClient,
  PropertyStatus,
  PropertyType,
  RentalOfferType,
  RoomStatus,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { loadConfig, loadRootEnvIfPresent } from '../common/env';

loadRootEnvIfPresent();
const prisma = new PrismaClient();

function createNeutralPlaceholderPng(): Buffer {
  // Valid 1x1 neutral slate-blue PNG buffer or lightweight minimal valid PNG
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP5FD6X2l1mNAAAAAElFTkSuQmCC',
    'base64',
  );
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo listings into production environment');
  }
  if (process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Set ALLOW_DEMO_SEED=true to run demo inventory import');
  }

  const config = loadConfig();
  const demoPng = createNeutralPlaceholderPng();
  const demoImgRel = 'demo/sample-room-placeholder.png';
  const demoImgFull = path.join(config.localStoragePublicDir, demoImgRel);
  await fs.mkdir(path.dirname(demoImgFull), { recursive: true });
  await fs.writeFile(demoImgFull, demoPng);
  const demoImgUrl = `${config.apiUrl}/public-assets/${demoImgRel}`;

  // Fictional synthetic demo owner (never real/scraped contact details)
  const demoOwnerEmail = 'sample-owner-demo@nestmate-demo.invalid';
  let demoOwner = await prisma.user.findUnique({ where: { email: demoOwnerEmail } });
  if (!demoOwner) {
    const pwdHash = await argon2.hash(crypto.randomBytes(24).toString('hex'), {
      type: argon2.argon2id,
    });
    demoOwner = await prisma.user.create({
      data: {
        email: demoOwnerEmail,
        fullName: 'Aarav Kulkarni (Sample Demo Profile)',
        passwordHash: pwdHash,
        role: UserRole.OWNER,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
        ownerProfile: {
          create: {
            displayName: 'Sample Mumbai Host (Demo)',
            bio: 'Fictional demo profile created solely to illustrate marketplace layout.',
            locality: 'Powai',
            verificationStatus: VerificationStatus.UNSUBMITTED,
          },
        },
        notificationPreferences: { create: {} },
      },
    });
  }

  const amenities = await prisma.amenity.findMany();
  const amenityMap = new Map(amenities.map((a) => [a.code, a.id]));

  const demoSpecs = [
    {
      slug: 'demo-powai-student-pg-sample',
      title: '[Sample] Student PG near IIT Powai Lakeview',
      description:
        'Illustrative sample listing for demonstration purposes only. Showcases room-wise PG layout, study desk setup, and NestLedger rent tracking. Not available for real booking.',
      propertyType: PropertyType.PG,
      rentalOfferType: RentalOfferType.ROOM_WISE,
      locality: 'Powai',
      pinCode: '400076',
      addressLine: 'Approximate locality centre, Powai, Mumbai (Sample)',
      latitude: 19.1176,
      longitude: 72.906,
      furnishing: FurnishingType.FULLY_FURNISHED,
      minimumStayMonths: 3,
      amenityCodes: ['wifi', 'ac', 'study_desk', 'laundry', 'water_purifier'],
      rooms: [
        {
          name: 'Twin Sharing Room A (Sample)',
          isWholePropertyUnit: false,
          occupancyType: OccupancyType.DOUBLE,
          capacity: 2,
          monthlyRentInr: '13500.00',
          securityDepositInr: '25000.00',
        },
        {
          name: 'Single Study Room B (Sample)',
          isWholePropertyUnit: false,
          occupancyType: OccupancyType.SINGLE,
          capacity: 1,
          monthlyRentInr: '18500.00',
          securityDepositInr: '35000.00',
        },
      ],
    },
    {
      slug: 'demo-andheri-west-private-room-sample',
      title: '[Sample] Private Study Room in Andheri West',
      description:
        'Illustrative sample listing near western suburban metro corridor. Synthetic description for UI preview and search testing only.',
      propertyType: PropertyType.PRIVATE_ROOM,
      rentalOfferType: RentalOfferType.ROOM_WISE,
      locality: 'Andheri West',
      pinCode: '400053',
      addressLine: 'Approximate locality centre, Andheri West, Mumbai (Sample)',
      latitude: 19.1364,
      longitude: 72.8296,
      furnishing: FurnishingType.SEMI_FURNISHED,
      minimumStayMonths: 6,
      amenityCodes: ['wifi', 'wardrobe', 'kitchen', 'cctv'],
      rooms: [
        {
          name: 'Private Bedroom 1 (Sample)',
          isWholePropertyUnit: false,
          occupancyType: OccupancyType.SINGLE,
          capacity: 1,
          monthlyRentInr: '19000.00',
          securityDepositInr: '40000.00',
        },
      ],
    },
    {
      slug: 'demo-vile-parle-2bhk-student-flat-sample',
      title: '[Sample] Complete 2BHK Student Flat in Vile Parle',
      description:
        'Illustrative whole-apartment offer for a student group near SVKM / Vile Parle campuses. Demonstrates whole-property rental modelling.',
      propertyType: PropertyType.APARTMENT,
      rentalOfferType: RentalOfferType.WHOLE_PROPERTY,
      locality: 'Vile Parle',
      pinCode: '400056',
      addressLine: 'Approximate locality centre, Vile Parle, Mumbai (Sample)',
      latitude: 19.099,
      longitude: 72.8442,
      furnishing: FurnishingType.FULLY_FURNISHED,
      minimumStayMonths: 11,
      amenityCodes: ['wifi', 'ac', 'fridge', 'kitchen', 'security_guard'],
      rooms: [
        {
          name: 'Entire 2BHK Apartment Unit (Sample)',
          isWholePropertyUnit: true,
          occupancyType: OccupancyType.ENTIRE_UNIT,
          capacity: 4,
          monthlyRentInr: '48000.00',
          securityDepositInr: '100000.00',
        },
      ],
    },
  ];

  for (const spec of demoSpecs) {
    const existing = await prisma.property.findUnique({
      where: { slug: spec.slug },
    });
    if (existing) continue;

    await prisma.property.create({
      data: {
        ownerId: demoOwner.id,
        title: spec.title,
        slug: spec.slug,
        description: spec.description,
        propertyType: spec.propertyType,
        rentalOfferType: spec.rentalOfferType,
        locality: spec.locality,
        pinCode: spec.pinCode,
        addressLine: spec.addressLine,
        latitude: spec.latitude,
        longitude: spec.longitude,
        isLocationApprox: true,
        furnishing: spec.furnishing,
        minimumStayMonths: spec.minimumStayMonths,
        houseRules: 'Sample house rules: Quiet hours 11 PM – 6 AM.',
        status: PropertyStatus.APPROVED,
        isDemo: true,
        demoBatchTag: 'synthetic-mmr-v2-sample',
        publishedAt: new Date(),
        images: {
          create: {
            storageKey: demoImgRel,
            publicUrl: demoImgUrl,
            caption: 'Neutral placeholder image (Demo listing)',
            isCover: true,
            isDemo: true,
          },
        },
        amenities: {
          create: spec.amenityCodes
            .map((code) => amenityMap.get(code))
            .filter((id): id is string => Boolean(id))
            .map((amenityId) => ({ amenityId })),
        },
        rooms: {
          create: spec.rooms.map((r) => ({
            name: r.name,
            isWholePropertyUnit: r.isWholePropertyUnit,
            occupancyType: r.occupancyType,
            capacity: r.capacity,
            monthlyRentInr: r.monthlyRentInr,
            securityDepositInr: r.securityDepositInr,
            furnishing: spec.furnishing,
            status: RoomStatus.AVAILABLE,
          })),
        },
      },
    });
  }

  console.log('[seed:demo] Synthetic isolated demo inventory verified.');
}

main()
  .catch((err) => {
    console.error('[seed:demo] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
