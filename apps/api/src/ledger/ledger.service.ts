import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BillAllocationRule,
  DepositStatus,
  DepositTransactionType,
  NotificationType,
  PaymentRecordStatus,
  Prisma,
  RentDueStatus,
  UserRole,
} from '@prisma/client';
import {
  fromPaiseToDecimalString,
  splitPaiseEqually,
  toPaise,
  toUtcDateOnly,
} from '@nestmate/shared';
import { StorageAdapter } from '../adapters/storage.adapter';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async generateRentDuesForTenancy(
    tenancyId: string,
    actorId: string,
    actorRole: UserRole,
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
    });
    if (!tenancy) throw new NotFoundException('Tenancy not found');
    if (
      actorRole !== UserRole.ADMIN &&
      tenancy.ownerId !== actorId &&
      tenancy.studentId !== actorId
    ) {
      throw new ForbiddenException('Not authorized for this tenancy');
    }

    return this.prisma.$transaction((tx) =>
      this.generateMonthlyDuesInTx(tx, tenancyId),
    );
  }

  /**
   * Idempotently generates monthly RentDue rows for a tenancy's active RentSchedule.
   * Safe against retries because of @@unique([tenancyId, periodMonth]).
   */
  async generateMonthlyDuesInTx(
    tx: Prisma.TransactionClient,
    tenancyId: string,
  ) {
    const schedule = await tx.rentSchedule.findFirst({
      where: { tenancyId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!schedule) return [];

    const start = toUtcDateOnly(schedule.startDate);
    const end = toUtcDateOnly(schedule.endDate);
    if (end <= start) return [];

    const monthlyPaise = toPaise(Number(schedule.monthlyRentInr));
    const createdOrExisting = [];

    let cursor = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1),
    );
    const endBoundary = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1),
    );

    while (cursor <= endBoundary) {
      const year = cursor.getUTCFullYear();
      const month = cursor.getUTCMonth();
      const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const monthStart = new Date(Date.UTC(year, month, 1));
      const nextMonthStart = new Date(Date.UTC(year, month + 1, 1));

      const overlapStart = start > monthStart ? start : monthStart;
      const overlapEnd = end < nextMonthStart ? end : nextMonthStart;
      const activeDays = Math.round(
        (overlapEnd.getTime() - overlapStart.getTime()) / (24 * 60 * 60 * 1000),
      );

      if (activeDays > 0) {
        const periodMonth = `${year}-${String(month + 1).padStart(2, '0')}`;
        const amountPaise =
          activeDays >= daysInMonth
            ? monthlyPaise
            : Math.round((monthlyPaise * activeDays) / daysInMonth);
        const amountStr = fromPaiseToDecimalString(amountPaise);
        const dueDayClamped = Math.min(schedule.dueDay, daysInMonth);
        const dueDate = new Date(Date.UTC(year, month, dueDayClamped));

        const existing = await tx.rentDue.findUnique({
          where: {
            tenancyId_periodMonth: { tenancyId, periodMonth },
          },
        });

        if (existing) {
          createdOrExisting.push(existing);
        } else {
          try {
            const due = await tx.rentDue.create({
              data: {
                tenancyId,
                rentScheduleId: schedule.id,
                periodMonth,
                dueDate,
                originalAmountInr: amountStr,
                adjustedAmountInr: amountStr,
                currency: schedule.currency,
                status: RentDueStatus.DUE,
              },
            });
            createdOrExisting.push(due);
          } catch (err) {
            if (
              err instanceof Prisma.PrismaClientKnownRequestError &&
              err.code === 'P2002'
            ) {
              const dup = await tx.rentDue.findUnique({
                where: { tenancyId_periodMonth: { tenancyId, periodMonth } },
              });
              if (dup) createdOrExisting.push(dup);
            } else {
              throw err;
            }
          }
        }
      }

      cursor = nextMonthStart;
    }

    return createdOrExisting;
  }

  async getTenancyLedger(
    tenancyId: string,
    userId: string,
    role: UserRole,
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
      include: {
        property: { select: { id: true, title: true, locality: true } },
        room: { select: { id: true, name: true } },
        student: { select: { id: true, fullName: true } },
        owner: { select: { id: true, fullName: true } },
        rentSchedules: { orderBy: { createdAt: 'desc' } },
        rentDues: {
          orderBy: { periodMonth: 'asc' },
          include: {
            payments: {
              orderBy: { createdAt: 'desc' },
              include: {
                evidences: {
                  select: {
                    id: true,
                    originalName: true,
                    mimeType: true,
                    sizeBytes: true,
                    note: true,
                    createdAt: true,
                  },
                },
              },
            },
            evidences: {
              select: {
                id: true,
                originalName: true,
                mimeType: true,
                sizeBytes: true,
                note: true,
                createdAt: true,
              },
            },
          },
        },
        securityDeposit: {
          include: {
            transactions: { orderBy: { transactionDate: 'desc' } },
          },
        },
        billAllocations: {
          orderBy: { createdAt: 'desc' },
          include: {
            utilityBill: {
              select: {
                id: true,
                title: true,
                category: true,
                billingMonth: true,
                totalAmountInr: true,
                dueDate: true,
                allocationRule: true,
                note: true,
              },
            },
          },
        },
      },
    });

    if (!tenancy) throw new NotFoundException('Tenancy not found');

    const isOwner = tenancy.ownerId === userId;
    const isStudent = tenancy.studentId === userId;
    if (!isOwner && !isStudent && role !== UserRole.ADMIN) {
      throw new ForbiddenException('Not authorized to view this tenancy ledger');
    }

    return {
      tenancy: {
        id: tenancy.id,
        status: tenancy.status,
        startDate: tenancy.startDate,
        endDate: tenancy.endDate,
        monthlyRentInr: Number(tenancy.monthlyRentInr),
        securityDepositInr: Number(tenancy.securityDepositInr),
        currency: tenancy.currency,
        property: tenancy.property,
        room: tenancy.room,
        student: tenancy.student,
        owner: tenancy.owner,
      },
      paymentDisclaimer:
        'NestMate 2.0 records offline rent and deposit payments. Neither student-submitted evidence nor owner-verified receipts are payment-gateway processed.',
      rentDues: tenancy.rentDues,
      securityDeposit: tenancy.securityDeposit,
      sharedBills: tenancy.billAllocations,
    };
  }

  async submitPaymentEvidence(
    studentId: string,
    rentDueId: string,
    input: {
      amountInr: number;
      paymentDate: string;
      methodLabel: string;
      referenceNumber?: string;
      note?: string;
    },
    file?: Express.Multer.File,
  ) {
    const due = await this.prisma.rentDue.findUnique({
      where: { id: rentDueId },
      include: { tenancy: true },
    });
    if (!due) throw new NotFoundException('Rent due not found');
    if (due.tenancy.studentId !== studentId) {
      throw new ForbiddenException('You can only submit payment evidence for your own rent dues');
    }

    let storedFile:
      | { storageKey: string; mimeType: string; sizeBytes: number; originalName: string }
      | undefined;

    if (file) {
      const saved = await this.storage.saveValidatedUpload({
        buffer: file.buffer,
        declaredMime: file.mimetype,
        originalName: file.originalname,
        visibility: 'private',
        folder: `payment-evidence/${due.tenancyId}`,
        maxBytes: 6 * 1024 * 1024,
      });
      storedFile = {
        storageKey: saved.storageKey,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        originalName: file.originalname.slice(0, 190),
      };
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      // Evidence upload NEVER automatically marks payment as received/verified
      const createdPayment = await tx.rentPayment.create({
        data: {
          rentDueId: due.id,
          recordedById: studentId,
          amountInr: input.amountInr.toFixed(2),
          currency: due.currency,
          paymentDate: toUtcDateOnly(input.paymentDate),
          methodLabel: input.methodLabel,
          referenceNumber: input.referenceNumber ?? null,
          status: PaymentRecordStatus.RECORDED_UNVERIFIED,
          note: input.note ?? null,
        },
      });

      if (storedFile) {
        await tx.paymentEvidence.create({
          data: {
            rentDueId: due.id,
            rentPaymentId: createdPayment.id,
            uploadedById: studentId,
            originalName: storedFile.originalName,
            mimeType: storedFile.mimeType,
            sizeBytes: storedFile.sizeBytes,
            storageKey: storedFile.storageKey,
            note: input.note ?? null,
          },
        });
      }

      await this.audit.log(
        {
          actorId: studentId,
          action: 'PAYMENT_EVIDENCE_SUBMITTED',
          entityType: 'RentPayment',
          entityId: createdPayment.id,
          metadata: {
            rentDueId: due.id,
            amountInr: input.amountInr,
            status: PaymentRecordStatus.RECORDED_UNVERIFIED,
          },
        },
        tx,
      );

      return createdPayment;
    });

    await this.notifications.dispatch({
      userId: due.tenancy.ownerId,
      type: NotificationType.PAYMENT_UPDATED,
      title: 'Payment evidence submitted by tenant',
      body: `Tenant recorded ₹${input.amountInr.toFixed(2)} for ${due.periodMonth}. Please verify receipt before marking paid.`,
      actionUrl: `/owner/rent`,
      idempotencyKey: `pay-ev:${payment.id}`,
    });

    return payment;
  }

  async verifyPayment(
    ownerId: string,
    paymentId: string,
    input: { decision: 'VERIFY' | 'DISPUTE' | 'REJECT'; note?: string },
  ) {
    const payment = await this.prisma.rentPayment.findUnique({
      where: { id: paymentId },
      include: { rentDue: { include: { tenancy: true } } },
    });
    if (!payment) throw new NotFoundException('Payment record not found');
    if (payment.rentDue.tenancy.ownerId !== ownerId) {
      throw new ForbiddenException('Only the property owner can verify this payment');
    }

    const nextStatus =
      input.decision === 'VERIFY'
        ? PaymentRecordStatus.OWNER_VERIFIED
        : input.decision === 'DISPUTE'
          ? PaymentRecordStatus.DISPUTED
          : PaymentRecordStatus.REJECTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.rentPayment.update({
        where: { id: paymentId },
        data: {
          status: nextStatus,
          verifiedById: ownerId,
          verifiedAt: new Date(),
          note: input.note ? `${payment.note ? payment.note + ' | ' : ''}Owner: ${input.note}` : payment.note,
        },
      });

      await this.recalculateRentDueStatusTx(tx, payment.rentDueId);

      await this.audit.log(
        {
          actorId: ownerId,
          action: 'PAYMENT_VERIFICATION_DECISION',
          entityType: 'RentPayment',
          entityId: paymentId,
          metadata: { decision: input.decision, nextStatus },
        },
        tx,
      );

      return saved;
    });

    await this.notifications.dispatch({
      userId: payment.rentDue.tenancy.studentId,
      type: NotificationType.PAYMENT_UPDATED,
      title: `Rent payment ${nextStatus.toLowerCase().replace('_', ' ')}`,
      body: `Owner marked your ${payment.rentDue.periodMonth} rent payment record as ${nextStatus}.`,
      actionUrl: `/ledger`,
      idempotencyKey: `pay-verif:${payment.id}:${nextStatus}`,
    });

    return updated;
  }

  async adjustRentDue(
    ownerId: string,
    rentDueId: string,
    input: {
      newAmountInr: number;
      status?: 'DUE' | 'WAIVED' | 'DISPUTED';
      reason: string;
    },
  ) {
    const due = await this.prisma.rentDue.findUnique({
      where: { id: rentDueId },
      include: { tenancy: true },
    });
    if (!due) throw new NotFoundException('Rent due not found');
    if (due.tenancy.ownerId !== ownerId) {
      throw new ForbiddenException('Only the property owner can adjust rent dues');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.rentDue.update({
        where: { id: rentDueId },
        data: {
          adjustedAmountInr: input.newAmountInr.toFixed(2),
          adjustmentReason: input.reason,
          adjustedById: ownerId,
          ...(input.status ? { status: input.status as RentDueStatus } : {}),
        },
      });

      const recalculated = await this.recalculateRentDueStatusTx(tx, rentDueId);

      await this.audit.log(
        {
          actorId: ownerId,
          action: 'RENT_DUE_ADJUSTED',
          entityType: 'RentDue',
          entityId: rentDueId,
          metadata: {
            originalAmountInr: Number(due.originalAmountInr),
            previousAdjustedInr: Number(due.adjustedAmountInr),
            newAdjustedInr: input.newAmountInr,
            reason: input.reason,
          },
        },
        tx,
      );

      return recalculated;
    });
  }

  async recordDepositTransaction(
    ownerId: string,
    tenancyId: string,
    input: {
      type: DepositTransactionType;
      amountInr: number;
      transactionDate: string;
      reason: string;
      referenceNote?: string;
    },
  ) {
    const tenancy = await this.prisma.tenancy.findUnique({
      where: { id: tenancyId },
      include: { securityDeposit: true },
    });
    if (!tenancy || !tenancy.securityDeposit) {
      throw new NotFoundException('Security deposit ledger not found');
    }
    if (tenancy.ownerId !== ownerId) {
      throw new ForbiddenException('Only the property owner can record deposit transactions');
    }

    const depositId = tenancy.securityDeposit.id;

    return this.prisma.$transaction(async (tx) => {
      const txn = await tx.depositTransaction.create({
        data: {
          securityDepositId: depositId,
          actorId: ownerId,
          type: input.type,
          amountInr: input.amountInr.toFixed(2),
          currency: tenancy.currency,
          transactionDate: toUtcDateOnly(input.transactionDate),
          reason: input.reason,
          referenceNote: input.referenceNote ?? null,
        },
      });

      const allTxns = await tx.depositTransaction.findMany({
        where: { securityDepositId: depositId },
      });

      let receivedPaise = 0;
      let adjustedPaise = 0;
      let refundedPaise = 0;
      for (const t of allTxns) {
        const p = toPaise(Number(t.amountInr));
        if (t.type === DepositTransactionType.RECEIVED) receivedPaise += p;
        else if (
          t.type === DepositTransactionType.DEDUCTION ||
          t.type === DepositTransactionType.ADJUSTMENT
        ) {
          adjustedPaise += p;
        } else if (t.type === DepositTransactionType.REFUND) {
          refundedPaise += p;
        }
      }

      const heldPaise = Math.max(0, receivedPaise - adjustedPaise - refundedPaise);
      let status: DepositStatus = DepositStatus.EXPECTED;
      if (receivedPaise > 0 && heldPaise === 0 && refundedPaise > 0) {
        status = DepositStatus.REFUNDED;
      } else if (receivedPaise > 0 && refundedPaise > 0 && heldPaise > 0) {
        status = DepositStatus.PARTIALLY_REFUNDED;
      } else if (receivedPaise > 0 && heldPaise === 0 && adjustedPaise > 0) {
        status = DepositStatus.FORFEITED;
      } else if (receivedPaise > 0) {
        status = DepositStatus.HELD;
      }

      const updatedDeposit = await tx.securityDeposit.update({
        where: { id: depositId },
        data: {
          receivedInr: fromPaiseToDecimalString(receivedPaise),
          adjustedInr: fromPaiseToDecimalString(adjustedPaise),
          refundedInr: fromPaiseToDecimalString(refundedPaise),
          heldInr: fromPaiseToDecimalString(heldPaise),
          status,
        },
      });

      await this.audit.log(
        {
          actorId: ownerId,
          action: 'DEPOSIT_TRANSACTION_RECORDED',
          entityType: 'DepositTransaction',
          entityId: txn.id,
          metadata: { type: input.type, amountInr: input.amountInr },
        },
        tx,
      );

      return { transaction: txn, securityDeposit: updatedDeposit };
    });
  }

  async createUtilityBill(
    ownerId: string,
    input: {
      propertyId: string;
      title: string;
      category: string;
      billingMonth: string;
      totalAmountInr: number;
      dueDate: string;
      allocationRule: BillAllocationRule;
      allocations: Array<{ tenancyId: string; value?: number }>;
      note?: string;
    },
  ) {
    const property = await this.prisma.property.findFirst({
      where: { id: input.propertyId, ownerId, isDemo: false },
    });
    if (!property) {
      throw new NotFoundException('Property not found for owner');
    }

    const tenancyIds = input.allocations.map((a) => a.tenancyId);
    const tenancies = await this.prisma.tenancy.findMany({
      where: {
        id: { in: tenancyIds },
        propertyId: input.propertyId,
        ownerId,
      },
    });
    if (tenancies.length !== tenancyIds.length) {
      throw new BadRequestException(
        'All allocated tenancies must belong to the selected property',
      );
    }

    const totalPaise = toPaise(input.totalAmountInr);
    const computedAllocations: Array<{
      tenancyId: string;
      allocatedAmountInr: string;
      allocationBasis: string;
    }> = [];

    if (input.allocationRule === BillAllocationRule.EQUAL_SPLIT) {
      const shares = splitPaiseEqually(totalPaise, input.allocations.length);
      input.allocations.forEach((alloc, idx) => {
        computedAllocations.push({
          tenancyId: alloc.tenancyId,
          allocatedAmountInr: fromPaiseToDecimalString(shares[idx]),
          allocationBasis: `Equal split (1/${input.allocations.length})`,
        });
      });
    } else if (input.allocationRule === BillAllocationRule.PERCENTAGE) {
      const sumPct = input.allocations.reduce(
        (sum, a) => sum + (a.value ?? 0),
        0,
      );
      if (Math.abs(sumPct - 100) > 0.01) {
        throw new BadRequestException('Percentage allocations must sum to 100%');
      }
      let assigned = 0;
      input.allocations.forEach((alloc, idx) => {
        const pct = alloc.value ?? 0;
        const share =
          idx === input.allocations.length - 1
            ? totalPaise - assigned
            : Math.round((totalPaise * pct) / 100);
        assigned += share;
        computedAllocations.push({
          tenancyId: alloc.tenancyId,
          allocatedAmountInr: fromPaiseToDecimalString(share),
          allocationBasis: `${pct}% share`,
        });
      });
    } else if (input.allocationRule === BillAllocationRule.FIXED_AMOUNT) {
      const sumFixed = input.allocations.reduce(
        (sum, a) => sum + toPaise(a.value ?? 0),
        0,
      );
      if (sumFixed !== totalPaise) {
        throw new BadRequestException(
          'Fixed allocation amounts must sum exactly to totalAmountInr',
        );
      }
      input.allocations.forEach((alloc) => {
        const p = toPaise(alloc.value ?? 0);
        computedAllocations.push({
          tenancyId: alloc.tenancyId,
          allocatedAmountInr: fromPaiseToDecimalString(p),
          allocationBasis: 'Fixed amount',
        });
      });
    } else {
      const totalUnits = input.allocations.reduce(
        (sum, a) => sum + (a.value ?? 0),
        0,
      );
      if (totalUnits <= 0) {
        throw new BadRequestException('Usage units must sum to a positive number');
      }
      let assigned = 0;
      input.allocations.forEach((alloc, idx) => {
        const units = alloc.value ?? 0;
        const share =
          idx === input.allocations.length - 1
            ? totalPaise - assigned
            : Math.round((totalPaise * units) / totalUnits);
        assigned += share;
        computedAllocations.push({
          tenancyId: alloc.tenancyId,
          allocatedAmountInr: fromPaiseToDecimalString(share),
          allocationBasis: `${units}/${totalUnits} usage units`,
        });
      });
    }

    return this.prisma.utilityBill.create({
      data: {
        propertyId: input.propertyId,
        createdById: ownerId,
        title: input.title,
        category: input.category,
        billingMonth: input.billingMonth,
        totalAmountInr: fromPaiseToDecimalString(totalPaise),
        dueDate: toUtcDateOnly(input.dueDate),
        allocationRule: input.allocationRule,
        note: input.note ?? null,
        allocations: {
          create: computedAllocations,
        },
      },
      include: {
        allocations: true,
      },
    });
  }

  async listOwnerBills(ownerId: string) {
    return this.prisma.utilityBill.findMany({
      where: { property: { ownerId, isDemo: false } },
      orderBy: { createdAt: 'desc' },
      include: {
        property: { select: { id: true, title: true } },
        allocations: {
          include: {
            tenancy: {
              select: {
                id: true,
                student: { select: { id: true, fullName: true } },
              },
            },
          },
        },
      },
    });
  }

  // Private Student Expenses — strictly scoped to studentId
  async listPrivateExpenses(studentId: string) {
    const items = await this.prisma.studentExpense.findMany({
      where: { studentId },
      orderBy: { expenseDate: 'desc' },
    });
    const totalInr = items.reduce((sum, e) => sum + Number(e.amountInr), 0);
    return {
      items,
      summary: {
        currency: 'INR',
        count: items.length,
        totalInr: Number(totalInr.toFixed(2)),
      },
    };
  }

  async createPrivateExpense(
    studentId: string,
    input: {
      tenancyId?: string;
      title: string;
      category: string;
      amountInr: number;
      expenseDate: string;
      note?: string;
    },
  ) {
    if (input.tenancyId) {
      const t = await this.prisma.tenancy.findFirst({
        where: { id: input.tenancyId, studentId },
      });
      if (!t) throw new ForbiddenException('Tenancy does not belong to you');
    }

    return this.prisma.studentExpense.create({
      data: {
        studentId,
        tenancyId: input.tenancyId ?? null,
        title: input.title,
        category: input.category,
        amountInr: input.amountInr.toFixed(2),
        expenseDate: toUtcDateOnly(input.expenseDate),
        note: input.note ?? null,
      },
    });
  }

  async deletePrivateExpense(studentId: string, expenseId: string) {
    const existing = await this.prisma.studentExpense.findFirst({
      where: { id: expenseId, studentId },
    });
    if (!existing) throw new NotFoundException('Expense not found');
    await this.prisma.studentExpense.delete({ where: { id: expenseId } });
    return { ok: true };
  }

  private async recalculateRentDueStatusTx(
    tx: Prisma.TransactionClient,
    rentDueId: string,
  ) {
    const due = await tx.rentDue.findUnique({
      where: { id: rentDueId },
      include: { payments: true },
    });
    if (!due) throw new NotFoundException('Rent due not found');

    const verifiedPaise = due.payments
      .filter((p) => p.status === PaymentRecordStatus.OWNER_VERIFIED)
      .reduce((sum, p) => sum + toPaise(Number(p.amountInr)), 0);

    const expectedPaise = toPaise(Number(due.adjustedAmountInr));
    let nextStatus = due.status;

    if (due.status !== RentDueStatus.WAIVED) {
      if (verifiedPaise >= expectedPaise && expectedPaise > 0) {
        nextStatus = RentDueStatus.PAID;
      } else if (verifiedPaise > 0) {
        nextStatus = RentDueStatus.PARTIAL;
      } else if (due.status !== RentDueStatus.DISPUTED) {
        nextStatus =
          due.dueDate.getTime() < Date.now()
            ? RentDueStatus.OVERDUE
            : RentDueStatus.DUE;
      }
    }

    return tx.rentDue.update({
      where: { id: rentDueId },
      data: {
        paidAmountInr: fromPaiseToDecimalString(verifiedPaise),
        status: nextStatus,
      },
    });
  }
}
