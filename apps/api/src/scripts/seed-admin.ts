import { PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import { loadRootEnvIfPresent } from '../common/env';

loadRootEnvIfPresent();
const prisma = new PrismaClient();

const DEFAULT_AMENITIES = [
  { code: 'wifi', label: 'High-Speed Wi-Fi', category: 'Connectivity' },
  { code: 'ac', label: 'Air Conditioning', category: 'Comfort' },
  { code: 'laundry', label: 'Washing Machine / Laundry', category: 'Utilities' },
  { code: 'fridge', label: 'Refrigerator', category: 'Kitchen' },
  { code: 'kitchen', label: 'Cooking Access / Kitchen', category: 'Kitchen' },
  { code: 'study_desk', label: 'Study Desk & Chair', category: 'Study' },
  { code: 'wardrobe', label: 'Personal Wardrobe', category: 'Storage' },
  { code: 'water_purifier', label: 'RO Water Purifier', category: 'Utilities' },
  { code: 'power_backup', label: 'Power Backup', category: 'Utilities' },
  { code: 'cctv', label: 'Common Area CCTV', category: 'Safety' },
  { code: 'security_guard', label: '24x7 Building Security', category: 'Safety' },
  { code: 'two_wheeler_parking', label: 'Two-Wheeler Parking', category: 'Transport' },
  { code: 'meals_optional', label: 'Tiffin / Meal Plan Available', category: 'Dining' },
];

const DEFAULT_SERVICE_CATEGORIES = [
  { slug: 'cleaning', name: 'Room & Home Cleaning', description: 'Deep cleaning and periodic housekeeping providers.', sortOrder: 1 },
  { slug: 'laundry', name: 'Laundry & Ironing', description: 'Weekly pickup/drop laundry services near student hubs.', sortOrder: 2 },
  { slug: 'groceries', name: 'Groceries & Tiffin', description: 'Daily essentials, water cans, and student meal plans.', sortOrder: 3 },
  { slug: 'furniture-rental', name: 'Furniture & Appliance Rental', description: 'Study desks, beds, fridges, and washing machine rentals.', sortOrder: 4 },
  { slug: 'internet', name: 'Broadband & Wi-Fi', description: 'Fibre broadband providers serving Mumbai & MMR.', sortOrder: 5 },
  { slug: 'moving', name: 'Movers & Packers', description: 'Local student luggage and flat shifting services.', sortOrder: 6 },
];

async function main() {
  // 1. Seed Amenities
  for (const item of DEFAULT_AMENITIES) {
    await prisma.amenity.upsert({
      where: { code: item.code },
      create: item,
      update: { label: item.label, category: item.category },
    });
  }

  // 2. Seed Platform Settings
  await prisma.platformSetting.upsert({
    where: { key: 'owner_accept_expiry_hours' },
    create: {
      key: 'owner_accept_expiry_hours',
      valueJson: 48,
      description: 'Hours a student has to confirm mutually agreed terms after owner acceptance',
    },
    update: {},
  });

  // 3. Seed NestAssist Categories & Directory Listings
  for (const cat of DEFAULT_SERVICE_CATEGORIES) {
    await prisma.serviceCategory.upsert({
      where: { slug: cat.slug },
      create: cat,
      update: { name: cat.name, description: cat.description, sortOrder: cat.sortOrder },
    });
  }

  const cleaningCat = await prisma.serviceCategory.findUnique({ where: { slug: 'cleaning' } });
  const laundryCat = await prisma.serviceCategory.findUnique({ where: { slug: 'laundry' } });
  const furnitureCat = await prisma.serviceCategory.findUnique({ where: { slug: 'furniture-rental' } });

  const sampleDirectory = [
    {
      categoryId: cleaningCat?.id,
      providerName: 'Urban Company (External Directory)',
      websiteUrl: 'https://www.urbancompany.com/mumbai',
      title: 'Deep Home & Bathroom Cleaning',
      description: 'Independent external marketplace for apartment and room deep cleaning across Mumbai suburbs.',
      serviceAreas: ['Andheri West', 'Bandra West', 'Powai', 'Dadar', 'Thane West'],
      priceSummary: 'See provider website',
    },
    {
      categoryId: laundryCat?.id,
      providerName: 'PickMyLaundry (External Directory)',
      websiteUrl: 'https://www.pickmylaundry.in',
      title: 'Student Per-Kg Wash & Fold',
      description: 'External doorstep laundry pickup and delivery service operating in select Mumbai pin codes.',
      serviceAreas: ['Andheri West', 'Powai', 'Vile Parle', 'Santacruz'],
      priceSummary: 'Per-kg pricing on provider site',
    },
    {
      categoryId: furnitureCat?.id,
      providerName: 'Furlenco (External Directory)',
      websiteUrl: 'https://www.furlenco.com/mumbai',
      title: 'Student Desk, Bed & Appliance Rentals',
      description: 'External monthly furniture and appliance rental service. Fulfilment and KYC handled by provider.',
      serviceAreas: ['All Mumbai & MMR'],
      priceSummary: 'Monthly plans on provider site',
    },
  ];

  for (const entry of sampleDirectory) {
    if (!entry.categoryId) continue;
    const provider = await prisma.serviceProvider.upsert({
      where: { name: entry.providerName },
      create: { name: entry.providerName, websiteUrl: entry.websiteUrl },
      update: { websiteUrl: entry.websiteUrl },
    });

    const existingListing = await prisma.serviceListing.findFirst({
      where: { providerId: provider.id, title: entry.title },
    });
    if (!existingListing) {
      await prisma.serviceListing.create({
        data: {
          categoryId: entry.categoryId,
          providerId: provider.id,
          title: entry.title,
          description: entry.description,
          serviceAreasJson: entry.serviceAreas,
          priceSummary: entry.priceSummary,
          isActive: true,
          links: {
            create: {
              label: 'Visit Provider Website',
              externalUrl: entry.websiteUrl,
            },
          },
        },
      });
    }
  }

  // 4. Seed Single Super Admin (no hardcoded password in source)
  const adminEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@nestmate.local').toLowerCase();
  const adminName = process.env.SUPER_ADMIN_NAME || 'NestMate Super Admin';
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (existingAdmin) {
    console.log(`[seed:admin] Super Admin already exists for ${adminEmail}`);
    return;
  }

  const providedPassword = process.env.SUPER_ADMIN_PASSWORD?.trim();
  const generatedOneTime = !providedPassword
    ? `${crypto.randomBytes(12).toString('base64url')}A1!`
    : undefined;
  const rawPassword = providedPassword || generatedOneTime!;

  const passwordHash = await argon2.hash(rawPassword, { type: argon2.argon2id });

  const createdAdmin = await prisma.user.create({
    data: {
      email: adminEmail,
      fullName: adminName,
      passwordHash,
      role: UserRole.ADMIN,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      mustChangePassword: !providedPassword,
      mfaRecommended: true,
    },
  });

  await prisma.notificationPreference.create({
    data: { userId: createdAdmin.id },
  });

  await prisma.auditLog.create({
    data: {
      actorId: createdAdmin.id,
      action: 'SUPER_ADMIN_PROVISIONED',
      entityType: 'User',
      entityId: createdAdmin.id,
      metadata: { mfaRecommended: true, generatedOneTimePassword: Boolean(generatedOneTime) },
    },
  });

  console.log(`[seed:admin] Provisioned single Super Admin: ${adminEmail}`);
  if (generatedOneTime) {
    console.log(`[seed:admin] ONE-TIME INITIAL PASSWORD (save securely and rotate immediately): ${generatedOneTime}`);
  }
}

main()
  .catch((err) => {
    console.error('[seed:admin] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
