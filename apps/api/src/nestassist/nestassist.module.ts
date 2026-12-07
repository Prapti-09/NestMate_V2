import { Module } from '@nestjs/common';
import { NestAssistController } from './nestassist.controller';
import { NestAssistService } from './nestassist.service';

@Module({
  controllers: [NestAssistController],
  providers: [NestAssistService],
  exports: [NestAssistService],
})
export class NestAssistModule {}
