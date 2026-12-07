import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  updateOwnerProfileSchema,
  updateStudentProfileSchema,
} from '@nestmate/shared';
import { UserRole, VerificationDocumentType } from '@prisma/client';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';

@Controller()
@UseGuards(SessionAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('students/me')
  @Roles(UserRole.STUDENT)
  getStudentMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getStudentMe(user.id);
  }

  @Patch('students/me')
  @Roles(UserRole.STUDENT)
  updateStudentMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateStudentProfileSchema))
    body: Record<string, unknown>,
  ) {
    return this.usersService.updateStudentMe(user.id, body);
  }

  @Get('owners/me')
  @Roles(UserRole.OWNER)
  getOwnerMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getOwnerMe(user.id);
  }

  @Patch('owners/me')
  @Roles(UserRole.OWNER)
  updateOwnerMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateOwnerProfileSchema))
    body: Record<string, unknown>,
  ) {
    return this.usersService.updateOwnerMe(user.id, body);
  }

  @Post('owners/me/verification-documents')
  @Roles(UserRole.OWNER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  uploadVerificationDocument(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('documentType') documentTypeRaw: string,
    @Body('propertyId') propertyId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('File upload is required');
    }
    const validTypes = Object.values(VerificationDocumentType) as string[];
    const documentType = validTypes.includes(documentTypeRaw)
      ? (documentTypeRaw as VerificationDocumentType)
      : VerificationDocumentType.IDENTITY_PROOF;

    return this.usersService.uploadOwnerVerificationDoc(
      user.id,
      file,
      documentType,
      propertyId || undefined,
    );
  }

  @Post('owners/me/submit-verification')
  @Roles(UserRole.OWNER)
  submitOwnerVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body('note') note?: string,
  ) {
    return this.usersService.submitOwnerVerification(user.id, note);
  }
}
