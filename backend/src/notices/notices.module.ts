import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { ZoomRegistrant } from './entities/zoom-registrant.entity';
import { NoticesController } from './notices.controller';
import { NoticesService } from './notices.service';
import { ZoomNoticesService } from './zoom-notices.service';
import { ZoomAttendanceScheduler } from './zoom-attendance.scheduler';
import { ZoomModule } from '../zoom/zoom.module';
import { StorageModule } from '../storage/storage.module';
import { RosterChangesService } from './roster-changes.service';

/** Обязательные уведомления: модальное окно при входе с кнопкой «Сделал». */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      MandatoryNotice,
      MandatoryNoticeAck,
      ZoomRegistrant,
    ]),
    ZoomModule,
    StorageModule,
  ],
  controllers: [NoticesController],
  providers: [
    NoticesService,
    ZoomNoticesService,
    ZoomAttendanceScheduler,
    RosterChangesService,
  ],
})
export class NoticesModule {}
