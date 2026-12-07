import { Module } from '@nestjs/common';
import { StorageAdapter } from '../adapters/storage.adapter';
import { CommunityController } from './community.controller';
import { CommunityService } from './community.service';

@Module({
  controllers: [CommunityController],
  providers: [CommunityService, StorageAdapter],
  exports: [CommunityService],
})
export class CommunityModule {}
