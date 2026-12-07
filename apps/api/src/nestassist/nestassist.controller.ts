import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { serviceCategorySchema, serviceListingSchema } from '@nestmate/shared';
import { UserRole } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { NestAssistService } from './nestassist.service';

@Controller()
export class NestAssistController {
  constructor(private readonly nestAssistService: NestAssistService) {}

  @Get('services/categories')
  listCategories() {
    return this.nestAssistService.listCategories(false);
  }

  @Get('services')
  listServices(
    @Query('category') categorySlug?: string,
    @Query('area') area?: string,
  ) {
    return this.nestAssistService.listListings({
      categorySlug: categorySlug || undefined,
      area: area || undefined,
    });
  }

  @Post('services/links/:id/click')
  trackClick(@Param('id') id: string) {
    return this.nestAssistService.trackOutboundClick(id);
  }

  // Admin management endpoints
  @Get('admin/services')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  adminListServices() {
    return Promise.all([
      this.nestAssistService.listCategories(true),
      this.nestAssistService.listListings({ includeInactive: true }),
    ]).then(([categories, listings]) => ({ categories, listings }));
  }

  @Post('admin/services/categories')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(serviceCategorySchema))
    body: Parameters<NestAssistService['upsertCategory']>[1],
  ) {
    return this.nestAssistService.upsertCategory(user.id, body);
  }

  @Patch('admin/services/categories/:id')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(serviceCategorySchema))
    body: Parameters<NestAssistService['upsertCategory']>[1],
  ) {
    return this.nestAssistService.upsertCategory(user.id, { ...body, id });
  }

  @Post('admin/services/listings')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  createListing(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(serviceListingSchema))
    body: Parameters<NestAssistService['createListing']>[1],
  ) {
    return this.nestAssistService.createListing(user.id, body);
  }

  @Patch('admin/services/listings/:id')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  updateListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(serviceListingSchema.partial()))
    body: Parameters<NestAssistService['updateListing']>[2],
  ) {
    return this.nestAssistService.updateListing(user.id, id, body);
  }
}
