import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { reportMessageSchema, sendMessageSchema } from '@nestmate/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';

@Controller()
@UseGuards(SessionAuthGuard)
export class MessagingController {
  constructor(
    private readonly messagingService: MessagingService,
    private readonly gateway: MessagingGateway,
  ) {}

  @Get('conversations')
  listConversations(@CurrentUser() user: AuthenticatedUser) {
    return this.messagingService.listConversations(user.id);
  }

  @Post('conversations')
  startConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body('propertyId') propertyId: string,
    @Body('rentalRequestId') rentalRequestId?: string,
  ) {
    if (!propertyId) throw new BadRequestException('propertyId is required');
    return this.messagingService.startOrGetConversation(
      user.id,
      user.role,
      propertyId,
      rentalRequestId,
    );
  }

  @Get('conversations/:id/messages')
  getMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.messagingService.getMessages(user.id, id);
  }

  @Post('conversations/:id/messages')
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: { body: string },
  ) {
    const result = await this.messagingService.sendMessage(user.id, id, body.body);
    this.gateway.broadcastMessage(id, result.memberIds, result.message);
    return result.message;
  }

  @Post('conversations/:id/read')
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.messagingService.markConversationRead(user.id, id);
  }

  @Post('conversations/:id/block')
  block(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('blocked') blocked?: boolean,
  ) {
    return this.messagingService.toggleBlock(user.id, id, blocked !== false);
  }

  @Post('messages/:id/report')
  reportMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reportMessageSchema)) body: { reason: string },
  ) {
    return this.messagingService.reportMessage(user.id, id, body.reason);
  }
}
