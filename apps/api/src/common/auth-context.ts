import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountStatus, UserRole } from '@prisma/client';
import * as crypto from 'node:crypto';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { loadConfig } from './env';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  sessionId: string;
  csrfToken: string;
}

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }
    return req.user;
  },
);

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  private readonly config = loadConfig();

  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const rawToken = req.cookies?.[this.config.sessionCookieName];
    if (!rawToken || typeof rawToken !== 'string') {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Valid session cookie is required',
      });
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Session is invalid or expired',
      });
    }

    if (session.user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'Account is suspended or deactivated',
      });
    }

    const method = req.method.toUpperCase();
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (isMutating) {
      const headerCsrf = req.headers['x-csrf-token'];
      if (
        typeof headerCsrf !== 'string' ||
        headerCsrf !== session.csrfToken
      ) {
        throw new ForbiddenException({
          code: 'CSRF_INVALID',
          message: 'Missing or invalid CSRF token',
        });
      }
    }

    req.user = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      role: session.user.role,
      status: session.user.status,
      emailVerifiedAt: session.user.emailVerifiedAt,
      phoneVerifiedAt: session.user.phoneVerifiedAt,
      sessionId: session.id,
      csrfToken: session.csrfToken,
    };

    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!requiredRoles.includes(req.user.role)) {
      throw new ForbiddenException({
        code: 'ROLE_FORBIDDEN',
        message: 'You do not have permission to perform this action',
      });
    }
    return true;
  }
}
