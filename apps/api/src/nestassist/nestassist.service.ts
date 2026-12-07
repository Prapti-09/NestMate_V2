import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NestAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  listCategories(includeInactive = false) {
    return this.prisma.serviceCategory.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listListings(query: {
    categorySlug?: string;
    area?: string;
    includeInactive?: boolean;
  }) {
    const items = await this.prisma.serviceListing.findMany({
      where: {
        ...(query.includeInactive ? {} : { isActive: true, provider: { isActive: true } }),
        ...(query.categorySlug
          ? { category: { slug: query.categorySlug } }
          : {}),
      },
      include: {
        category: true,
        provider: true,
        links: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!query.area) return items;
    const targetArea = query.area.trim().toLowerCase();
    return items.filter((item) => {
      const areas = Array.isArray(item.serviceAreasJson)
        ? (item.serviceAreasJson as string[])
        : [];
      return areas.some(
        (a) =>
          a.toLowerCase().includes(targetArea) ||
          a.toLowerCase() === 'all mumbai & mmr',
      );
    });
  }

  async trackOutboundClick(linkId: string) {
    const link = await this.prisma.serviceLink.findUnique({
      where: { id: linkId },
    });
    if (!link) throw new NotFoundException('Service link not found');

    const updated = await this.prisma.serviceLink.update({
      where: { id: linkId },
      data: { outboundClicks: { increment: 1 } },
    });

    return {
      externalUrl: updated.externalUrl,
      outboundClicks: updated.outboundClicks,
      disclosure:
        'External booking, payment, fulfilment and support are handled independently by the external service provider. NestMate lists providers for student convenience and does not imply official endorsement or partnership.',
    };
  }

  async upsertCategory(
    adminId: string,
    input: {
      id?: string;
      slug: string;
      name: string;
      description?: string;
      isActive: boolean;
      sortOrder: number;
    },
  ) {
    const res = input.id
      ? await this.prisma.serviceCategory.update({
          where: { id: input.id },
          data: {
            slug: input.slug,
            name: input.name,
            description: input.description ?? null,
            isActive: input.isActive,
            sortOrder: input.sortOrder,
          },
        })
      : await this.prisma.serviceCategory.create({
          data: {
            slug: input.slug,
            name: input.name,
            description: input.description ?? null,
            isActive: input.isActive,
            sortOrder: input.sortOrder,
          },
        });

    await this.audit.log({
      actorId: adminId,
      action: input.id ? 'NESTASSIST_CATEGORY_UPDATED' : 'NESTASSIST_CATEGORY_CREATED',
      entityType: 'ServiceCategory',
      entityId: res.id,
    });

    return res;
  }

  async createListing(
    adminId: string,
    input: {
      categoryId: string;
      providerName: string;
      title: string;
      description: string;
      serviceAreas: string[];
      externalUrl: string;
      priceSummary?: string;
      isActive: boolean;
    },
  ) {
    const provider = await this.prisma.serviceProvider.upsert({
      where: { name: input.providerName },
      create: { name: input.providerName, websiteUrl: input.externalUrl },
      update: {},
    });

    const listing = await this.prisma.serviceListing.create({
      data: {
        categoryId: input.categoryId,
        providerId: provider.id,
        title: input.title,
        description: input.description,
        serviceAreasJson: input.serviceAreas,
        priceSummary: input.priceSummary ?? null,
        isActive: input.isActive,
        links: {
          create: {
            label: 'Visit External Provider',
            externalUrl: input.externalUrl,
          },
        },
      },
      include: { category: true, provider: true, links: true },
    });

    await this.audit.log({
      actorId: adminId,
      action: 'NESTASSIST_LISTING_CREATED',
      entityType: 'ServiceListing',
      entityId: listing.id,
    });

    return listing;
  }

  async updateListing(
    adminId: string,
    listingId: string,
    input: Partial<{
      categoryId: string;
      title: string;
      description: string;
      serviceAreas: string[];
      externalUrl: string;
      priceSummary?: string;
      isActive: boolean;
    }>,
  ) {
    const existing = await this.prisma.serviceListing.findUnique({
      where: { id: listingId },
      include: { links: true },
    });
    if (!existing) throw new NotFoundException('Service listing not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.externalUrl && existing.links[0]) {
        await tx.serviceLink.update({
          where: { id: existing.links[0].id },
          data: { externalUrl: input.externalUrl },
        });
      }
      return tx.serviceListing.update({
        where: { id: listingId },
        data: {
          ...(input.categoryId ? { categoryId: input.categoryId } : {}),
          ...(input.title ? { title: input.title } : {}),
          ...(input.description ? { description: input.description } : {}),
          ...(input.serviceAreas ? { serviceAreasJson: input.serviceAreas } : {}),
          ...(input.priceSummary !== undefined
            ? { priceSummary: input.priceSummary }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: { category: true, provider: true, links: true },
      });
    });

    await this.audit.log({
      actorId: adminId,
      action: 'NESTASSIST_LISTING_UPDATED',
      entityType: 'ServiceListing',
      entityId: listingId,
    });

    return updated;
  }
}
