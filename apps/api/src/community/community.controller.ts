import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createComplaintSchema, createReviewSchema } from '@nestmate/shared';
import { UserRole } from '@prisma/client';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { CommunityService } from './community.service';

@Controller()
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  @Post('complaints')
  @UseGuards(SessionAuthGuard)
  createComplaint(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createComplaintSchema))
    body: Parameters<CommunityService['createComplaint']>[1],
  ) {
    return this.communityService.createComplaint(user.id, body);
  }

  @Get('complaints/me')
  @UseGuards(SessionAuthGuard)
  listMyComplaints(@CurrentUser() user: AuthenticatedUser) {
    return this.communityService.listMyComplaints(user.id);
  }

  @Post('complaints/:id/evidence')
  @UseGuards(SessionAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 6 * 1024 * 1024 },
    }),
  )
  uploadEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Evidence file is required');
    return this.communityService.uploadComplaintEvidence(user.id, id, file);
  }

  @Post('reviews')
  @UseGuards(SessionAuthGuard, RolesGuard)
  @Roles(UserRole.STUDENT)
  createReview(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createReviewSchema))
    body: Parameters<CommunityService['createReview']>[1],
  ) {
    return this.communityService.createReview(user.id, body);
  }

  @Get('properties/:id/reviews')
  listPropertyReviews(@Param('id') id: string) {
    return this.communityService.listPropertyReviews(id);
  }

  @Post('reviews/:id/report')
  @UseGuards(SessionAuthGuard)
  reportReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('reason') reason: string,
  ) {
    if (!reason || reason.trim().length < 5) {
      throw new BadRequestException('Report reason must be at least 5 characters');
    }
    return this.communityService.reportReview(user.id, id, reason.trim());
  }
}
