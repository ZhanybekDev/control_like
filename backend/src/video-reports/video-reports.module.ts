import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubdivisionRegion } from '../config-options/entities/subdivision-region.entity';
import { KpdModule } from '../kpd/kpd.module';
import { StorageModule } from '../storage/storage.module';
import { AccountRemovalSubscriber } from './account-removal.subscriber';
import { VideoCase } from './entities/video-case.entity';
import { VideoReport } from './entities/video-report.entity';
import { MyVideoReportsController } from './my-video-reports.controller';
import { VideoReportsAdminController } from './video-reports-admin.controller';
import { VideoReportsService } from './video-reports.service';
import { ReportVideoTranscoder } from './video-transcode';

// KpdModule — ради резолва сотрудника по логину и проекции видео в КПД. Цикла
// нет: модуль КПД о видео знает только чистые функции (`bailiff.ts`,
// `video-summary.ts`) и сырой запрос к `video_report`, а не этот модуль.
@Module({
  imports: [
    TypeOrmModule.forFeature([VideoReport, VideoCase, SubdivisionRegion]),
    StorageModule,
    KpdModule,
  ],
  controllers: [MyVideoReportsController, VideoReportsAdminController],
  providers: [
    VideoReportsService,
    ReportVideoTranscoder,
    AccountRemovalSubscriber,
  ],
})
export class VideoReportsModule {}
