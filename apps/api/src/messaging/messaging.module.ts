import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { MessagingController } from './messaging.controller';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';

@Module({
  controllers: [MessagingController],
  providers: [MessagingService, MessagingGateway, RateLimitService],
  exports: [MessagingService],
})
export class MessagingModule {}
