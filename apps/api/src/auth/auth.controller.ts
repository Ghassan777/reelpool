import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  type LoginRequest,
  LoginRequestSchema,
  type MeResponse,
  MeResponseSchema,
  type MfaCodeRequest,
  MfaCodeRequestSchema,
  type MfaSetupResponse,
  MfaSetupResponseSchema,
  type RegisterRequest,
  RegisterRequestSchema,
  type RegisterResponse,
  RegisterResponseSchema,
  type VerifyEmailRequest,
  VerifyEmailRequestSchema,
  type VerifyEmailResponse,
  VerifyEmailResponseSchema,
} from '@reelpool/contracts';
import type { Request, Response } from 'express';
import { openApiSchema } from '../common/openapi-schema.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type AuthContext, requestMeta } from './auth-context.js';
import { AuthService } from './auth.service.js';
import { AllowPendingMfa, AllowUnverified, CurrentAuth, Public } from './decorators.js';
import { SessionService } from './session.service.js';

const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });

@ApiTags('auth')
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Post('register')
  @Public()
  @HttpCode(202)
  @Throttle(perMinute(5))
  @ApiOperation({ summary: 'Create a creator or business account and email a verification link. Same answer if the email is taken.' })
  @ApiBody({ schema: openApiSchema(RegisterRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(RegisterResponseSchema) })
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Req() req: Request,
  ): Promise<RegisterResponse> {
    await this.auth.register(body, requestMeta(req));
    return { status: 'verification_sent' };
  }

  @Post('verify-email')
  @Public()
  @HttpCode(200)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Confirm an email address with the token from the verification link.' })
  @ApiBody({ schema: openApiSchema(VerifyEmailRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(VerifyEmailResponseSchema) })
  async verifyEmail(
    @Body(new ZodValidationPipe(VerifyEmailRequestSchema)) body: VerifyEmailRequest,
    @Req() req: Request,
  ): Promise<VerifyEmailResponse> {
    await this.auth.verifyEmail(body.token, requestMeta(req));
    return { status: 'verified' };
  }

  @Post('resend-verification')
  @AllowUnverified()
  @AllowPendingMfa()
  @HttpCode(204)
  @Throttle(perMinute(3))
  @ApiOperation({ summary: 'Email a new verification link to the signed-in user (no-op if already verified).' })
  @ApiNoContentResponse()
  async resendVerification(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.auth.resendVerification(auth);
  }

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Sign in. Sets the session cookie. Check session.mfaRequired / mfaPassed in the response.' })
  @ApiBody({ schema: openApiSchema(LoginRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(MeResponseSchema) })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const current = (req.cookies as Record<string, unknown> | undefined)?.[this.sessions.cookieName];
    const { token, expiresAt } = await this.auth.login(body, requestMeta(req), typeof current === 'string' ? current : undefined);
    res.cookie(this.sessions.cookieName, token, this.sessions.cookieOptions(expiresAt));
    const auth = await this.sessions.resolve(token);
    if (!auth) throw new Error('Session created at login could not be resolved');
    return this.auth.me(auth);
  }

  @Post('logout')
  @AllowUnverified()
  @AllowPendingMfa()
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out of this browser.' })
  @ApiNoContentResponse()
  async logout(@CurrentAuth() auth: AuthContext, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(auth);
    res.clearCookie(this.sessions.cookieName, this.sessions.clearCookieOptions());
  }

  @Post('logout-all')
  @AllowUnverified()
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out of every device.' })
  @ApiNoContentResponse()
  async logoutAll(@CurrentAuth() auth: AuthContext, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logoutEverywhere(auth, requestMeta(req));
    res.clearCookie(this.sessions.cookieName, this.sessions.clearCookieOptions());
  }

  @Get('me')
  @AllowUnverified()
  @AllowPendingMfa()
  @ApiOperation({ summary: 'The signed-in user, roles, permissions and session MFA state.' })
  @ApiOkResponse({ schema: openApiSchema(MeResponseSchema) })
  me(@CurrentAuth() auth: AuthContext): MeResponse {
    return this.auth.me(auth);
  }

  @Post('mfa/setup')
  @AllowPendingMfa()
  @HttpCode(200)
  @Throttle(perMinute(5))
  @ApiOperation({ summary: 'Start TOTP enrolment: returns a secret and otpauth:// URI (show as a QR code).' })
  @ApiOkResponse({ schema: openApiSchema(MfaSetupResponseSchema) })
  setupMfa(@CurrentAuth() auth: AuthContext): Promise<MfaSetupResponse> {
    return this.auth.setupMfa(auth);
  }

  @Post('mfa/enable')
  @AllowPendingMfa()
  @HttpCode(204)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Finish TOTP enrolment with a code from the authenticator app. Also passes MFA for this session.' })
  @ApiBody({ schema: openApiSchema(MfaCodeRequestSchema) })
  @ApiNoContentResponse()
  async enableMfa(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(MfaCodeRequestSchema)) body: MfaCodeRequest,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.enableMfa(auth, body.code, requestMeta(req));
  }

  @Post('mfa/verify')
  @AllowPendingMfa()
  @HttpCode(204)
  @Throttle(perMinute(10))
  @ApiOperation({ summary: 'Pass MFA for this session with a TOTP code. Five wrong codes revoke the session.' })
  @ApiBody({ schema: openApiSchema(MfaCodeRequestSchema) })
  @ApiNoContentResponse()
  async verifyMfa(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(MfaCodeRequestSchema)) body: MfaCodeRequest,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.verifyMfa(auth, body.code, requestMeta(req));
  }
}
