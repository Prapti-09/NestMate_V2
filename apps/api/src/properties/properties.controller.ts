import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  createPropertySchema,
  createRoomBlockoutSchema,
  createRoomSchema,
  updatePropertySchema,
  updateRoomSchema,
} from '@nestmate/shared';
import {
  FurnishingType,
  OccupancyType,
  PropertyType,
  UserRole,
} from '@prisma/client';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { PropertiesService } from './properties.service';

@Controller()
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get('localities')
  listLocalities() {
    return this.propertiesService.listLocalities();
  }

  @Get('amenities')
  listAmenities() {
    return this.propertiesService.listAmenities();
  }

  @Get('properties')
  searchPublic(
    @Query('q') q?: string,
    @Query('locality') locality?: string,
    @Query('pinCode') pinCode?: string,
    @Query('propertyType') propertyType?: PropertyType,
    @Query('occupancy') occupancy?: OccupancyType,
    @Query('furnishing') furnishing?: FurnishingType,
    @Query('minRent') minRent?: string,
    @Query('maxRent') maxRent?: string,
    @Query('amenities') amenities?: string,
    @Query('moveInDate') moveInDate?: string,
    @Query('minStayMonths') minStayMonths?: string,
    @Query('includeDemo') includeDemo?: string,
    @Query('demoOnly') demoOnly?: string,
    @Query('sort') sort?: 'newest' | 'rent_asc' | 'rent_desc',
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.propertiesService.searchPublicProperties({
      q: q || undefined,
      locality: locality || undefined,
      pinCode: pinCode || undefined,
      propertyType: propertyType || undefined,
      occupancy: occupancy || undefined,
      furnishing: furnishing || undefined,
      minRent: minRent ? Number(minRent) : undefined,
      maxRent: maxRent ? Number(maxRent) : undefined,
      amenityCodes: amenities
        ? amenities.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      moveInDate: moveInDate || undefined,
      minStayMonths: minStayMonths ? Number(minStayMonths) : undefined,
      includeDemo: includeDemo === 'true',
      demoOnly: demoOnly === 'true',
      sort: sort || 'newest',
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 12,
    });
  }

  @Get('properties/:id')
  getPublicDetail(@Param('id') id: string) {
    return this.propertiesService.getPublicPropertyDetail(id);
  }

  @Get('properties/:id/rooms')
  getPublicRooms(@Param('id') id: string) {
    return this.propertiesService.getPublicPropertyRooms(id);
  }

  // Student Saved Properties
  @Get('saved-properties')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  listSaved(@CurrentUser() user: AuthenticatedUser) {
    return this.propertiesService.listSavedProperties(user.id);
  }

  @Post('saved-properties')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  saveProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Body('propertyId') propertyId: string,
  ) {
    if (!propertyId) throw new BadRequestException('propertyId is required');
    return this.propertiesService.saveProperty(user.id, propertyId);
  }

  @Delete('saved-properties/:propertyId')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  unsaveProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Param('propertyId') propertyId: string,
  ) {
    return this.propertiesService.unsaveProperty(user.id, propertyId);
  }

  // Owner endpoints
  @Get('owner/overview')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  getOwnerOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.propertiesService.getOwnerOverview(user.id);
  }

  @Get('owner/properties')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  listOwnerProperties(@CurrentUser() user: AuthenticatedUser) {
    return this.propertiesService.listOwnerProperties(user.id);
  }

  @Post('owner/properties')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  createProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPropertySchema))
    body: Parameters<PropertiesService['createOwnerProperty']>[1],
  ) {
    return this.propertiesService.createOwnerProperty(user.id, body);
  }

  @Patch('owner/properties/:id')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  updateProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePropertySchema))
    body: Parameters<PropertiesService['updateOwnerProperty']>[2],
  ) {
    return this.propertiesService.updateOwnerProperty(user.id, id, body);
  }

  @Post('owner/properties/:id/submit')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  submitProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('note') note?: string,
  ) {
    return this.propertiesService.submitPropertyForReview(user.id, id, note);
  }

  @Post('owner/properties/:id/archive')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  archiveProperty(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.propertiesService.archiveOwnerProperty(user.id, id);
  }

  @Post('owner/properties/:id/images')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadPropertyImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('caption') caption?: string,
    @Body('isCover') isCover?: string,
  ) {
    if (!file) throw new BadRequestException('Image file is required');
    return this.propertiesService.uploadPropertyImage(
      user.id,
      id,
      file,
      caption,
      isCover === 'true',
    );
  }

  @Post('owner/properties/:id/rooms')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  createRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') propertyId: string,
    @Body(new ZodValidationPipe(createRoomSchema))
    body: Parameters<PropertiesService['createRoom']>[2],
  ) {
    return this.propertiesService.createRoom(user.id, propertyId, body);
  }

  @Patch('owner/rooms/:roomId')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  updateRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
    @Body(new ZodValidationPipe(updateRoomSchema))
    body: Parameters<PropertiesService['updateRoom']>[2],
  ) {
    return this.propertiesService.updateRoom(user.id, roomId, body);
  }

  @Post('owner/rooms/:roomId/blockouts')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.OWNER)
  addBlockout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
    @Body(new ZodValidationPipe(createRoomBlockoutSchema))
    body: Parameters<PropertiesService['addRoomBlockout']>[2],
  ) {
    return this.propertiesService.addRoomBlockout(user.id, roomId, body);
  }
}
