import { Module } from '@nestjs/common';
import { BusinessesController, InvitationsController } from './businesses.controller.js';
import { BusinessesService } from './businesses.service.js';

@Module({ controllers: [BusinessesController, InvitationsController], providers: [BusinessesService] })
export class BusinessesModule {}
