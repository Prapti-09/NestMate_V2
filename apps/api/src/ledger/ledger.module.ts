import { Global, Module } from '@nestjs/common';
import { StorageAdapter } from '../adapters/storage.adapter';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';

@Global()
@Module({
  controllers: [LedgerController],
  providers: [LedgerService, StorageAdapter],
  exports: [LedgerService],
})
export class LedgerModule {}
