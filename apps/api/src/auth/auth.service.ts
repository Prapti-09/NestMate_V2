import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AccountStatus,
  NotificationType,
  UserRole,
  VerificationCodeChannel,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import { EmailAdapter } from '../adapters/email.adapter';
import { AuditService } from '../audit/audit.service';
import { hashToken } from '../common/auth-context';
import { loadConfig } from '../common/env';
import { RateLimitService } from '../common/rate-limit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  private readonly config = loadConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly emailAdapter: EmailAdapter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async register(
    input: {
      email: string;
      phone?: string;
      fullName: string;
      password: string;
      role: 'STUDENT' | 'OWNER';
    },
    meta: { ip?: string; userAgent?: string },
  ) {
    this.rateLimit.consume(`register:${meta.ip || 'local'}`, 10, 15 * 60 * 1000);

    if (input.role !== UserRole.STUDENT && input.role !== UserRole.OWNER) {
      throw new ForbiddenException('Public registration is limited to Student and Owner accounts');
    }

    const email = input.email.toLowerCase();
    const existingEmail = await this.prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    if (input.phone) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phone: input.phone },
      });
      if (existingPhone) {
        throw new ConflictException({
          code: 'PHONE_EXISTS',
          message: 'An account with this mobile number already exists',
        });
      }
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          phone: input.phone ?? null,
          fullName: input.fullName,
          passwordHash,
          role: input.role,
          status: AccountStatus.ACTIVE,
        },
      });

      if (input.role === UserRole.STUDENT) {
        await tx.studentProfile.create({ data: { userId: created.id } });
      } else {
        await tx.ownerProfile.create({
          data: {
            userId: created.id,
            displayName: input.fullName,
          },
        });
      }

      await tx.notificationPreference.create({
        data: { userId: created.id },
      });

      await this.audit.log(
        {
          actorId: created.id,
          action: 'USER_REGISTERED',
          entityType: 'User',
          entityId: created.id,
          metadata: { role: input.role },
          ipAddress: meta.ip,
        },
        tx,
      );

      return created;
    });

    await this.issueVerificationCode(
      user.id,
      VerificationCodeChannel.EMAIL,
      user.email,
    );

    const session = await this.createSession(user.id, meta);

    return {
      user: this.sanitizeUser(user),
      csrfToken: session.csrfToken,
      rawSessionToken: session.rawToken,
      expiresAt: session.expiresAt,
    };
  }

  async login(
    input: { email: string; password: string },
    meta: { ip?: string; userAgent?: string },
  ) {
    const email = input.email.toLowerCase();
    this.rateLimit.consume(`login:${meta.ip || 'local'}:${email}`, 12, 15 * 60 * 1000);

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const valid = await argon2.verify(user.passwordHash, input.password);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'This account has been suspended or deactivated',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.audit.log({
      actorId: user.id,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ip,
    });

    const session = await this.createSession(user.id, meta);

    return {
      user: this.sanitizeUser(user),
      csrfToken: session.csrfToken,
      rawSessionToken: session.rawToken,
      expiresAt: session.expiresAt,
    };
  }

  async logout(sessionId: string, userId: string): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: userId,
      action: 'USER_LOGOUT',
      entityType: 'Session',
      entityId: sessionId,
    });
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        studentProfile: true,
        ownerProfile: true,
        notificationPreferences: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return {
      ...this.sanitizeUser(user),
      studentProfile: user.studentProfile,
      ownerProfile: user.ownerProfile,
      notificationPreferences: user.notificationPreferences,
    };
  }

  async requestEmailVerification(userId: string) {
    this.rateLimit.consume(`verify_req_email:${userId}`, 5, 15 * 60 * 1000);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    if (user.emailVerifiedAt) {
      return { ok: true, alreadyVerified: true };
    }
    await this.issueVerificationCode(
      user.id,
      VerificationCodeChannel.EMAIL,
      user.email,
    );
    return { ok: true, message: 'Verification code sent to your email address' };
  }

  async verifyEmail(userId: string, code: string) {
    this.rateLimit.consume(`verify_email:${userId}`, 10, 15 * 60 * 1000);
    await this.consumeCode(userId, VerificationCodeChannel.EMAIL, code);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
    await this.audit.log({
      actorId: userId,
      action: 'EMAIL_VERIFIED',
      entityType: 'User',
      entityId: userId,
    });
    return this.sanitizeUser(updated);
  }

  async requestPhoneVerification(userId: string) {
    this.rateLimit.consume(`verify_req_phone:${userId}`, 5, 15 * 60 * 1000);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.phone) {
      throw new BadRequestException('Please save a mobile number on your profile first');
    }
    if (user.phoneVerifiedAt) {
      return { ok: true, alreadyVerified: true };
    }
    await this.issueVerificationCode(
      user.id,
      VerificationCodeChannel.PHONE,
      user.phone,
    );
    return {
      ok: true,
      message: 'Verification code generated for your mobile number',
    };
  }

  async verifyPhone(userId: string, code: string) {
    this.rateLimit.consume(`verify_phone:${userId}`, 10, 15 * 60 * 1000);
    await this.consumeCode(userId, VerificationCodeChannel.PHONE, code);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { phoneVerifiedAt: new Date() },
    });
    await this.audit.log({
      actorId: userId,
      action: 'PHONE_VERIFIED',
      entityType: 'User',
      entityId: userId,
    });
    return this.sanitizeUser(updated);
  }

  async forgotPassword(emailRaw: string, ip?: string) {
    const email = emailRaw.toLowerCase();
    this.rateLimit.consume(`forgot:${ip || 'local'}:${email}`, 5, 15 * 60 * 1000);

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.status === AccountStatus.ACTIVE) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      await this.prisma.verificationCode.create({
        data: {
          userId: user.id,
          channel: VerificationCodeChannel.PASSWORD_RESET,
          target: user.email,
          codeHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      await this.emailAdapter.send({
        to: user.email,
        subject: '[NestMate 2.0] Password reset instructions',
        text: `Use this password reset token within 30 minutes: ${rawToken}\nReset URL: ${this.config.appUrl}/reset-password?token=${rawToken}`,
      });
    }

    return {
      ok: true,
      message:
        'If an active account exists for that email, reset instructions have been sent.',
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.verificationCode.findFirst({
      where: {
        channel: VerificationCodeChannel.PASSWORD_RESET,
        codeHash: hashToken(token),
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!record) {
      throw new BadRequestException('Reset token is invalid or expired');
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.verificationCode.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      });
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, mustChangePassword: false },
      });
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log(
        {
          actorId: record.userId,
          action: 'PASSWORD_RESET',
          entityType: 'User',
          entityId: record.userId,
        },
        tx,
      );
    });

    await this.notifications.dispatch({
      userId: record.userId,
      type: NotificationType.SECURITY_NOTICE,
      title: 'Password changed',
      body: 'Your NestMate 2.0 account password was reset and active sessions were signed out.',
      idempotencyKey: `pwd-reset:${record.id}`,
      isMandatory: true,
    });

    return { ok: true };
  }

  private async createSession(
    userId: string,
    meta: { ip?: string; userAgent?: string },
  ) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(
      Date.now() + this.config.sessionTtlHours * 60 * 60 * 1000,
    );

    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(rawToken),
        csrfToken,
        ipAddress: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 290) ?? null,
        expiresAt,
      },
    });

    return { rawToken, csrfToken, expiresAt };
  }

  private async issueVerificationCode(
    userId: string,
    channel: VerificationCodeChannel,
    target: string,
  ): Promise<void> {
    const code = String(crypto.randomInt(100000, 1000000));
    await this.prisma.verificationCode.create({
      data: {
        userId,
        channel,
        target,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    await this.emailAdapter.send({
      to: target,
      subject: `[NestMate 2.0] Your ${channel.toLowerCase()} verification code`,
      text: `Your NestMate 2.0 verification code for ${target} is: ${code}. It expires in 15 minutes.`,
    });
  }

  private async consumeCode(
    userId: string,
    channel: VerificationCodeChannel,
    code: string,
  ): Promise<void> {
    const latest = await this.prisma.verificationCode.findFirst({
      where: {
        userId,
        channel,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest) {
      throw new BadRequestException('No active verification code found. Request a new one.');
    }

    if (latest.attempts >= 5) {
      throw new BadRequestException('Maximum verification attempts exceeded. Request a new code.');
    }

    if (latest.codeHash !== hashToken(code)) {
      await this.prisma.verificationCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid verification code');
    }

    await this.prisma.verificationCode.update({
      where: { id: latest.id },
      data: { consumedAt: new Date() },
    });
  }

  sanitizeUser(user: {
    id: string;
    email: string;
    phone: string | null;
    fullName: string;
    role: UserRole;
    status: AccountStatus;
    emailVerifiedAt: Date | null;
    phoneVerifiedAt: Date | null;
    mustChangePassword: boolean;
    mfaRecommended: boolean;
    createdAt: Date;
  }) {
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
      mustChangePassword: user.mustChangePassword,
      mfaRecommended: user.mfaRecommended,
      createdAt: user.createdAt,
    };
  }
}
