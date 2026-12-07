import { Module } from '@nestjs/common';
import { StorageAdapter } from '../adapters/storage.adapter';
import { PrivateFilesController } from './private-files.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController, PrivateFilesController],
  providers: [UsersService, StorageAdapter],
  exports: [UsersService, StorageAdapter],
})
export class UsersModule {}
