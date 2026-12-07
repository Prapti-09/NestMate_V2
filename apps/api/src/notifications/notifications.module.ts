import { Global, Module } from '@nestjs/common';
import { EmailAdapter } from '../adapters/email.adapter';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, EmailAdapter],
  exports: [NotificationsService, EmailAdapter],
})
export class NotificationsModule {}
