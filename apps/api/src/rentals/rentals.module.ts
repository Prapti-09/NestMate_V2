import { Module } from '@nestjs/common';
import { StorageAdapter } from '../adapters/storage.adapter';
import { RentalsController } from './rentals.controller';
import { RentalsService } from './rentals.service';

@Module({
  controllers: [RentalsController],
  providers: [RentalsService, StorageAdapter],
  exports: [RentalsService],
})
export class RentalsModule {}
