import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { NoticesController } from './notices.controller';
import { NoticesService } from './notices.service';

/** Обязательные уведомления: модальное окно при входе с кнопкой «Сделал». */
@Module({
  imports: [TypeOrmModule.forFeature([MandatoryNotice, MandatoryNoticeAck])],
  controllers: [NoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}
