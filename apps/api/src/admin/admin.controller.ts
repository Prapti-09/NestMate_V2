import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  adminListingDecisionSchema,
  adminResolveComplaintSchema,
  adminVerificationDecisionSchema,
} from '@nestmate/shared';
import {
  AccountStatus,
  PropertyStatus,
  ReviewStatus,
  UserRole,
} from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { AdminService } from './admin.service';

@Controller('admin')
@UseGuards(SessionAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('analytics')
  getAnalytics() {
    return this.adminService.getAnalytics();
  }

  @Get('verifications/owners')
  listOwnerVerifications() {
    return this.adminService.listOwnerVerifications();
  }

  @Post('verifications/owners/:id/decision')
  decideOwnerVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminVerificationDecisionSchema))
    body: {
      decision: 'VERIFIED' | 'CHANGES_REQUESTED' | 'REJECTED';
      reason: string;
    },
  ) {
    return this.adminService.decideOwnerVerification(user.id, id, body);
  }

  @Get('listings')
  listListings(@Query('status') status?: PropertyStatus) {
    return this.adminService.listListingsForModeration(status || undefined);
  }

  @Post('listings/:id/decision')
  decideListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminListingDecisionSchema))
    body: {
      decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED' | 'SUSPENDED';
      reason: string;
    },
  ) {
    return this.adminService.decideListing(user.id, id, body);
  }

  @Get('complaints')
  listComplaints() {
    return this.adminService.listComplaints();
  }

  @Post('complaints/:id/decision')
  resolveComplaint(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminResolveComplaintSchema))
    body: Parameters<AdminService['resolveComplaint']>[2],
  ) {
    return this.adminService.resolveComplaint(user.id, id, body);
  }

  @Get('users')
  listUsers() {
    return this.adminService.listUsers();
  }

  @Post('users/:id/status')
  updateUserStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('status') status: AccountStatus,
    @Body('reason') reason: string,
  ) {
    if (!Object.values(AccountStatus).includes(status)) {
      throw new BadRequestException('Invalid account status');
    }
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException('Moderation reason is required');
    }
    return this.adminService.updateUserStatus(
      user.id,
      id,
      status,
      reason.trim(),
    );
  }

  @Get('reviews')
  listReviews() {
    return this.adminService.listReviews();
  }

  @Post('reviews/:id/moderate')
  moderateReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('status') status: ReviewStatus,
    @Body('reason') reason: string,
  ) {
    if (!Object.values(ReviewStatus).includes(status)) {
      throw new BadRequestException('Invalid review status');
    }
    return this.adminService.moderateReview(
      user.id,
      id,
      status,
      reason || 'Moderated by admin',
    );
  }

  @Get('audit-logs')
  listAuditLogs(@Query('limit') limit?: string) {
    return this.adminService.listAuditLogs(limit ? Number(limit) : 100);
  }

  @Get('settings')
  listSettings() {
    return this.adminService.listSettings();
  }

  @Patch('settings/:key')
  updateSetting(
    @CurrentUser() user: AuthenticatedUser,
    @Param('key') key: string,
    @Body('value') value: unknown,
    @Body('description') description?: string,
  ) {
    if (value === undefined) {
      throw new BadRequestException('Setting value is required');
    }
    return this.adminService.updateSetting(user.id, key, value, description);
  }
}
