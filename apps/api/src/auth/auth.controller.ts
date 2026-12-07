import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyCodeSchema,
} from '@nestmate/shared';
import { Request, Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  SessionAuthGuard,
} from '../common/auth-context';
import { loadConfig } from '../common/env';
import { ZodValidationPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  private readonly config = loadConfig();

  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema))
    body: {
      email: string;
      phone?: string;
      fullName: string;
      password: string;
      role: 'STUDENT' | 'OWNER';
    },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setSessionCookie(res, result.rawSessionToken, result.expiresAt);
    return { user: result.user, csrfToken: result.csrfToken };
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema))
    body: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setSessionCookie(res, result.rawSessionToken, result.expiresAt);
    return { user: result.user, csrfToken: result.csrfToken };
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.sessionId, user.id);
    res.clearCookie(this.config.sessionCookieName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      path: '/',
    });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.authService.getMe(user.id);
    return { user: profile, csrfToken: user.csrfToken };
  }

  @Post('request-email-code')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  requestEmailCode(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.requestEmailVerification(user.id);
  }

  @Post('verify-email')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  verifyEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCodeSchema)) body: { code: string },
  ) {
    return this.authService.verifyEmail(user.id, body.code);
  }

  @Post('request-phone-code')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  requestPhoneCode(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.requestPhoneVerification(user.id);
  }

  @Post('verify-phone')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard)
  verifyPhone(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyCodeSchema)) body: { code: string },
  ) {
    return this.authService.verifyPhone(user.id, body.code);
  }

  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string },
    @Req() req: Request,
  ) {
    return this.authService.forgotPassword(body.email, req.ip);
  }

  @Post('reset-password')
  @HttpCode(200)
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema))
    body: { token: string; password: string },
  ) {
    return this.authService.resetPassword(body.token, body.password);
  }

  private setSessionCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(this.config.sessionCookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      expires: expiresAt,
      path: '/',
    });
  }
}
