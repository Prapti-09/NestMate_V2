import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { StorageAdapter } from '../adapters/storage.adapter';
import {
  AuthenticatedUser,
  CurrentUser,
  SessionAuthGuard,
} from '../common/auth-context';
import { PrismaService } from '../prisma/prisma.service';

@Controller('files/private')
@UseGuards(SessionAuthGuard)
export class PrivateFilesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageAdapter,
  ) {}

  @Get('verification-document/:id')
  async downloadVerificationDoc(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const doc = await this.prisma.verificationDocument.findUnique({
      where: { id },
    });
    if (!doc) throw new NotFoundException('Document not found');

    if (user.role !== UserRole.ADMIN && doc.ownerId !== user.id) {
      throw new ForbiddenException('You are not authorized to access this document');
    }

    const buf = await this.storage.readFileBuffer('private', doc.storageKey);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.originalName)}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }

  @Get('payment-evidence/:id')
  async downloadPaymentEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const ev = await this.prisma.paymentEvidence.findUnique({
      where: { id },
      include: { rentDue: { include: { tenancy: true } } },
    });
    if (!ev) throw new NotFoundException('Payment evidence not found');

    const tenancy = ev.rentDue.tenancy;
    const isParty =
      tenancy.studentId === user.id || tenancy.ownerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('You are not authorized to access this file');
    }

    const buf = await this.storage.readFileBuffer('private', ev.storageKey);
    res.setHeader('Content-Type', ev.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(ev.originalName)}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }

  @Get('tenancy-document/:id')
  async downloadTenancyDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const doc = await this.prisma.tenancyDocument.findUnique({
      where: { id },
      include: { tenancy: true },
    });
    if (!doc) throw new NotFoundException('Tenancy document not found');

    const isParty =
      doc.tenancy.studentId === user.id || doc.tenancy.ownerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('You are not authorized to access this document');
    }

    const buf = await this.storage.readFileBuffer('private', doc.storageKey);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(doc.originalName)}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }

  @Get('complaint-evidence/:id')
  async downloadComplaintEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const ev = await this.prisma.complaintEvidence.findUnique({
      where: { id },
      include: { complaint: true },
    });
    if (!ev) throw new NotFoundException('Complaint evidence not found');

    if (user.role !== UserRole.ADMIN && ev.complaint.reporterId !== user.id) {
      throw new ForbiddenException('You are not authorized to access this evidence');
    }

    const buf = await this.storage.readFileBuffer('private', ev.storageKey);
    res.setHeader('Content-Type', ev.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(ev.originalName)}"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  }
}
