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
import {
  cancellationRequestSchema,
  cancellationResponseSchema,
  confirmTermsSchema,
  createRentalRequestSchema,
  extensionRequestSchema,
  ownerDecisionSchema,
  proposeTermsSchema,
} from '@nestmate/shared';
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
import { RentalsService } from './rentals.service';

@Controller()
@UseGuards(SessionAuthGuard, RolesGuard)
export class RentalsController {
  constructor(private readonly rentalsService: RentalsService) {}

  @Post('rooms/:roomId/requests')
  @Roles(UserRole.STUDENT)
  createRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('roomId') roomId: string,
    @Body(new ZodValidationPipe(createRentalRequestSchema))
    body: Parameters<RentalsService['createRentalRequest']>[2],
  ) {
    return this.rentalsService.createRentalRequest(user.id, roomId, body);
  }

  @Get('students/me/requests')
  @Roles(UserRole.STUDENT)
  listStudentRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.rentalsService.listStudentRequests(user.id);
  }

  @Get('owner/requests')
  @Roles(UserRole.OWNER)
  listOwnerRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.rentalsService.listOwnerRequests(user.id);
  }

  @Get('requests/:id')
  getRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.rentalsService.getRequestDetail(id, user.id, user.role);
  }

  @Post('requests/:id/withdraw')
  @Roles(UserRole.STUDENT)
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    return this.rentalsService.withdrawRequest(user.id, id, reason);
  }

  @Post('requests/:id/respond-info')
  @Roles(UserRole.STUDENT)
  respondInfo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('message') message: string,
  ) {
    if (!message || message.trim().length < 2) {
      throw new BadRequestException('Response message is required');
    }
    return this.rentalsService.respondToInfoRequest(user.id, id, message.trim());
  }

  @Post('requests/:id/confirm-terms')
  @Roles(UserRole.STUDENT)
  confirmTerms(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(confirmTermsSchema))
    body: { termsId: string; agreed: true },
  ) {
    return this.rentalsService.studentConfirmTerms(user.id, id, body.termsId);
  }

  // Strictly OWNER-only endpoints — Admin cannot accept/reject rental requests
  @Post('owner/requests/:id/review')
  @Roles(UserRole.OWNER)
  markUnderReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ownerDecisionSchema)) body: { reason?: string },
  ) {
    return this.rentalsService.ownerMarkUnderReview(user.id, id, body.reason);
  }

  @Post('owner/requests/:id/request-info')
  @Roles(UserRole.OWNER)
  requestInfo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ownerDecisionSchema))
    body: { message?: string; reason?: string },
  ) {
    const text = body.message || body.reason;
    if (!text) throw new BadRequestException('Information request message is required');
    return this.rentalsService.ownerRequestInfo(user.id, id, text);
  }

  @Post('owner/requests/:id/propose-terms')
  @Roles(UserRole.OWNER)
  proposeTerms(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(proposeTermsSchema))
    body: Parameters<RentalsService['ownerProposeTerms']>[2],
  ) {
    return this.rentalsService.ownerProposeTerms(user.id, id, body);
  }

  @Post('owner/requests/:id/accept')
  @Roles(UserRole.OWNER)
  acceptForStudentConfirmation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ownerDecisionSchema)) body: { reason?: string },
  ) {
    return this.rentalsService.ownerAcceptForStudentConfirmation(
      user.id,
      id,
      body.reason,
    );
  }

  @Post('owner/requests/:id/reject')
  @Roles(UserRole.OWNER)
  rejectRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ownerDecisionSchema)) body: { reason?: string },
  ) {
    if (!body.reason) {
      throw new BadRequestException('Rejection reason is required');
    }
    return this.rentalsService.ownerRejectRequest(user.id, id, body.reason);
  }

  // Tenancies
  @Get('students/me/tenancies')
  @Roles(UserRole.STUDENT)
  listStudentTenancies(@CurrentUser() user: AuthenticatedUser) {
    return this.rentalsService.listStudentTenancies(user.id);
  }

  @Get('owner/tenancies')
  @Roles(UserRole.OWNER)
  listOwnerTenancies(@CurrentUser() user: AuthenticatedUser) {
    return this.rentalsService.listOwnerTenancies(user.id);
  }

  @Get('tenancies/:id')
  getTenancy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.rentalsService.getTenancyDetail(id, user.id, user.role);
  }

  @Post('tenancies/:id/move-in')
  @Roles(UserRole.OWNER)
  moveIn(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rentalsService.recordMoveIn(user.id, id);
  }

  @Post('tenancies/:id/move-out')
  @Roles(UserRole.OWNER)
  moveOut(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rentalsService.recordMoveOut(user.id, id);
  }

  @Post('tenancies/:id/cancellations')
  @Roles(UserRole.STUDENT, UserRole.OWNER)
  submitCancellation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancellationRequestSchema))
    body: { proposedEndDate: string; reason: string },
  ) {
    return this.rentalsService.submitCancellationRequest(user.id, id, body);
  }

  @Post('cancellations/:id/respond')
  @Roles(UserRole.STUDENT, UserRole.OWNER)
  respondCancellation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancellationResponseSchema))
    body: { decision: 'AGREE' | 'DECLINE' | 'DISPUTE'; responseNote?: string },
  ) {
    return this.rentalsService.respondToCancellation(user.id, id, body);
  }

  @Post('tenancies/:id/extensions')
  @Roles(UserRole.STUDENT, UserRole.OWNER)
  requestExtension(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(extensionRequestSchema))
    body: { newEndDate: string; monthlyRentInr?: number; note?: string },
  ) {
    return this.rentalsService.requestExtension(user.id, id, body);
  }

  @Post('tenancies/:id/documents')
  @Roles(UserRole.STUDENT, UserRole.OWNER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  uploadTenancyDoc(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('title') title: string,
    @Body('documentType') documentType: string,
  ) {
    if (!file) throw new BadRequestException('Document file is required');
    return this.rentalsService.uploadTenancyDocument(
      user.id,
      id,
      file,
      title || file.originalname,
      documentType || 'AGREEMENT',
    );
  }
}
