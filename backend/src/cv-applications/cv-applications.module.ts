import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CvApplicationsController } from './cv-applications.controller';
import { CvApplicationsService } from './cv-applications.service';
import { CvApplication } from './entities/cv-application.entity';
import { CvDocument } from './entities/cv-document.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CvApplication, CvDocument])],
  controllers: [CvApplicationsController],
  providers: [CvApplicationsService],
})
export class CvApplicationsModule {}
