import { Module } from '@nestjs/common';
import { MapAdapter } from '../adapters/map.adapter';
import { StorageAdapter } from '../adapters/storage.adapter';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

@Module({
  controllers: [PropertiesController],
  providers: [PropertiesService, MapAdapter, StorageAdapter],
  exports: [PropertiesService, MapAdapter],
})
export class PropertiesModule {}
