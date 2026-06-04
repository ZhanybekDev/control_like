import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { InstagramModule } from '../instagram/instagram.module';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';

@Module({
  imports: [AccountsModule, InstagramModule],
  controllers: [LikesController],
  providers: [LikesService],
  exports: [LikesService],
})
export class LikesModule {}
