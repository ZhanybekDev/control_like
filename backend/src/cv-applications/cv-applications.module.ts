import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CvApplicationsController } from './cv-applications.controller';
import { CvApplicationsService } from './cv-applications.service';
import { CvApplication } from './entities/cv-application.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CvApplication])],
  controllers: [CvApplicationsController],
  providers: [CvApplicationsService],
})
export class CvApplicationsModule {}
