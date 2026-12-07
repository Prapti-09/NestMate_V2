import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  adjustRentDueSchema,
  createStudentExpenseSchema,
  createUtilityBillSchema,
  depositTransactionSchema,
  submitPaymentEvidenceSchema,
  verifyPaymentSchema,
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
import { LedgerService } from './ledger.service';

@Controller()
@UseGuards(SessionAuthGuard, RolesGuard)
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('tenancies/:id/ledger')
  getTenancyLedger(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') tenancyId: string,
  ) {
    return this.ledgerService.getTenancyLedger(tenancyId, user.id, user.role);
  }

  @Post('tenancies/:id/rent-dues/generate')
  generateRentDues(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') tenancyId: string,
  ) {
    return this.ledgerService.generateRentDuesForTenancy(
      tenancyId,
      user.id,
      user.role,
    );
  }

  @Post('rent-dues/:id/payment-evidence')
  @Roles(UserRole.STUDENT)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 6 * 1024 * 1024 },
    }),
  )
  submitPaymentEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') rentDueId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() rawBody: Record<string, unknown>,
  ) {
    const parsed = submitPaymentEvidenceSchema.parse({
      amountInr: Number(rawBody.amountInr),
      paymentDate: String(rawBody.paymentDate),
      methodLabel: String(rawBody.methodLabel),
      referenceNumber: rawBody.referenceNumber
        ? String(rawBody.referenceNumber)
        : undefined,
      note: rawBody.note ? String(rawBody.note) : undefined,
    });
    return this.ledgerService.submitPaymentEvidence(
      user.id,
      rentDueId,
      parsed,
      file,
    );
  }

  @Post('rent-payments/:id/verify')
  @Roles(UserRole.OWNER)
  verifyPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') paymentId: string,
    @Body(new ZodValidationPipe(verifyPaymentSchema))
    body: { decision: 'VERIFY' | 'DISPUTE' | 'REJECT'; note?: string },
  ) {
    return this.ledgerService.verifyPayment(user.id, paymentId, body);
  }

  @Patch('rent-dues/:id/adjust')
  @Roles(UserRole.OWNER)
  adjustRentDue(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') rentDueId: string,
    @Body(new ZodValidationPipe(adjustRentDueSchema))
    body: { newAmountInr: number; status?: 'DUE' | 'WAIVED' | 'DISPUTED'; reason: string },
  ) {
    return this.ledgerService.adjustRentDue(user.id, rentDueId, body);
  }

  @Post('tenancies/:id/deposit/transactions')
  @Roles(UserRole.OWNER)
  recordDepositTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') tenancyId: string,
    @Body(new ZodValidationPipe(depositTransactionSchema))
    body: Parameters<LedgerService['recordDepositTransaction']>[2],
  ) {
    return this.ledgerService.recordDepositTransaction(user.id, tenancyId, body);
  }

  @Post('owner/bills')
  @Roles(UserRole.OWNER)
  createUtilityBill(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUtilityBillSchema))
    body: Parameters<LedgerService['createUtilityBill']>[1],
  ) {
    return this.ledgerService.createUtilityBill(user.id, body);
  }

  @Get('owner/bills')
  @Roles(UserRole.OWNER)
  listOwnerBills(@CurrentUser() user: AuthenticatedUser) {
    return this.ledgerService.listOwnerBills(user.id);
  }

  @Get('students/me/expenses')
  @Roles(UserRole.STUDENT)
  listPrivateExpenses(@CurrentUser() user: AuthenticatedUser) {
    return this.ledgerService.listPrivateExpenses(user.id);
  }

  @Post('students/me/expenses')
  @Roles(UserRole.STUDENT)
  createPrivateExpense(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStudentExpenseSchema))
    body: Parameters<LedgerService['createPrivateExpense']>[1],
  ) {
    return this.ledgerService.createPrivateExpense(user.id, body);
  }

  @Delete('students/me/expenses/:id')
  @Roles(UserRole.STUDENT)
  deletePrivateExpense(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') expenseId: string,
  ) {
    return this.ledgerService.deletePrivateExpense(user.id, expenseId);
  }
}
