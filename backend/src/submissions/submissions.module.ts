import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module';
import { InstagramModule } from '../instagram/instagram.module';
import { TelegramSenderModule } from '../telegram/telegram-sender.module';
import { UsersModule } from '../users/users.module';
import { AccountSubmission } from './entities/account-submission.entity';
import { SubmissionsController } from './submissions.controller';
import { SubmissionsService } from './submissions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AccountSubmission]),
    InstagramModule,
    AccountsModule,
    TelegramSenderModule,
    UsersModule,
  ],
  controllers: [SubmissionsController],
  providers: [SubmissionsService],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
