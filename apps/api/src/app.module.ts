import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CommunityModule } from './community/community.module';
import { HealthController } from './health.controller';
import { LedgerModule } from './ledger/ledger.module';
import { MessagingModule } from './messaging/messaging.module';
import { NestAssistModule } from './nestassist/nestassist.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.module';
import { RentalsModule } from './rentals/rentals.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    PropertiesModule,
    LedgerModule,
    RentalsModule,
    MessagingModule,
    CommunityModule,
    NestAssistModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
