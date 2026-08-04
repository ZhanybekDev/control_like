import { IsIn } from 'class-validator';
import { CV_STATUSES, type CvStatus } from '../entities/cv-application.entity';

export class UpdateCvStatusDto {
  @IsIn([...CV_STATUSES])
  status: CvStatus;
}
