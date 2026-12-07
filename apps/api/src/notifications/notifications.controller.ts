import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { notificationPreferencesSchema } from '@nestmate/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  SessionAuthGuard,
} from '../common/auth-context';
import { ZodValidationPipe } from '../common/zod.pipe';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(SessionAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.listForUser(user.id);
  }

  @Post(':id/read')
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const updated = await this.notificationsService.markRead(user.id, id);
    if (!updated) throw new NotFoundException('Notification not found');
    return updated;
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllRead(user.id);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(notificationPreferencesSchema))
    body: {
      emailRentalUpdates?: boolean;
      emailMessages?: boolean;
      emailRentReminders?: boolean;
      inAppMarketingTips?: boolean;
    },
  ) {
    return this.notificationsService.updatePreferences(user.id, body);
  }
}
