import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  type AcceptInvitationResponse,
  AcceptInvitationResponseSchema,
  type Business,
  type BusinessListResponse,
  BusinessListResponseSchema,
  BusinessSchema,
  type ChangeMemberRoleRequest,
  ChangeMemberRoleRequestSchema,
  type CreateBusinessRequest,
  CreateBusinessRequestSchema,
  type InvitationPreview,
  InvitationPreviewSchema,
  type InvitationTokenRequest,
  InvitationTokenRequestSchema,
  type InviteMemberRequest,
  InviteMemberRequestSchema,
  type TeamResponse,
  TeamResponseSchema,
  type UpdateBusinessRequest,
  UpdateBusinessRequestSchema,
} from '@reelpool/contracts';
import type { Request } from 'express';
import { type AuthContext, requestMeta } from '../auth/auth-context.js';
import { CurrentAuth, RequirePermissions } from '../auth/decorators.js';
import { openApiSchema } from '../common/openapi-schema.js';
import { UuidParamPipe } from '../common/uuid-param.pipe.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { BusinessesService } from './businesses.service.js';

@ApiTags('businesses')
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService) {}

  @Post()
  @RequirePermissions('business.create')
  @ApiOperation({ summary: 'Create a business. The caller becomes its owner.' })
  @ApiBody({ schema: openApiSchema(CreateBusinessRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(BusinessSchema) })
  create(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(CreateBusinessRequestSchema)) body: CreateBusinessRequest, @Req() req: Request): Promise<Business> {
    return this.businesses.create(auth, body, requestMeta(req));
  }

  @Get()
  @ApiOperation({ summary: 'Businesses the caller belongs to, with their role in each.' })
  @ApiOkResponse({ schema: openApiSchema(BusinessListResponseSchema) })
  async list(@CurrentAuth() auth: AuthContext): Promise<BusinessListResponse> {
    return { businesses: await this.businesses.listMine(auth) };
  }

  @Get(':id')
  @ApiOkResponse({ schema: openApiSchema(BusinessSchema) })
  get(@CurrentAuth() auth: AuthContext, @Param('id', UuidParamPipe) id: string): Promise<Business> {
    return this.businesses.get(auth, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update the profile (owners and managers).' })
  @ApiBody({ schema: openApiSchema(UpdateBusinessRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(BusinessSchema) })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UuidParamPipe) id: string,
    @Body(new ZodValidationPipe(UpdateBusinessRequestSchema)) body: UpdateBusinessRequest,
    @Req() req: Request,
  ): Promise<Business> {
    return this.businesses.update(auth, id, body, requestMeta(req));
  }

  @Get(':id/team')
  @ApiOperation({ summary: 'Members, and pending invitations (owners only).' })
  @ApiOkResponse({ schema: openApiSchema(TeamResponseSchema) })
  team(@CurrentAuth() auth: AuthContext, @Param('id', UuidParamPipe) id: string): Promise<TeamResponse> {
    return this.businesses.team(auth, id);
  }

  @Post(':id/invitations')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Invite someone by email as MANAGER or VIEWER (owners only). Re-inviting replaces the old link.' })
  @ApiBody({ schema: openApiSchema(InviteMemberRequestSchema) })
  @ApiNoContentResponse()
  async invite(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UuidParamPipe) id: string,
    @Body(new ZodValidationPipe(InviteMemberRequestSchema)) body: InviteMemberRequest,
    @Req() req: Request,
  ): Promise<void> {
    await this.businesses.invite(auth, id, body, requestMeta(req));
  }

  @Delete(':id/invitations/:invitationId')
  @HttpCode(204)
  @ApiNoContentResponse()
  async revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UuidParamPipe) id: string,
    @Param('invitationId', UuidParamPipe) invitationId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.businesses.revokeInvitation(auth, id, invitationId, requestMeta(req));
  }

  @Patch(':id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: "Change a member's role (owners only). The last owner can't be demoted." })
  @ApiBody({ schema: openApiSchema(ChangeMemberRoleRequestSchema) })
  @ApiNoContentResponse()
  async changeRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UuidParamPipe) id: string,
    @Param('userId', UuidParamPipe) userId: string,
    @Body(new ZodValidationPipe(ChangeMemberRoleRequestSchema)) body: ChangeMemberRoleRequest,
    @Req() req: Request,
  ): Promise<void> {
    await this.businesses.changeMember(auth, id, userId, body.role, requestMeta(req));
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a member (owners), or leave (yourself). The last owner can\'t leave.' })
  @ApiNoContentResponse()
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UuidParamPipe) id: string,
    @Param('userId', UuidParamPipe) userId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.businesses.changeMember(auth, id, userId, null, requestMeta(req));
  }
}

/** Invitee side. Needs a verified session; the invitation must match the signed-in email to accept. */
@ApiTags('businesses')
@Controller('invitations')
@UseGuards(ThrottlerGuard)
export class InvitationsController {
  constructor(private readonly businesses: BusinessesService) {}

  @Post('preview')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Which business and role an invitation token is for.' })
  @ApiBody({ schema: openApiSchema(InvitationTokenRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(InvitationPreviewSchema) })
  preview(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(InvitationTokenRequestSchema)) body: InvitationTokenRequest): Promise<InvitationPreview> {
    return this.businesses.previewInvitation(auth, body.token);
  }

  @Post('accept')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiBody({ schema: openApiSchema(InvitationTokenRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(AcceptInvitationResponseSchema) })
  async accept(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(InvitationTokenRequestSchema)) body: InvitationTokenRequest,
    @Req() req: Request,
  ): Promise<AcceptInvitationResponse> {
    return { businessId: await this.businesses.acceptInvitation(auth, body.token, requestMeta(req)) };
  }
}
