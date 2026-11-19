import { IsIn, IsOptional } from 'class-validator';
import {
  NOTICE_ANSWERS,
  type NoticeAnswer,
} from '../entities/mandatory-notice.entity';

/** «Сделал»; у сверки состава ПССИ — с ответом, верен ли список. */
export class AckNoticeDto {
  @IsOptional()
  @IsIn(NOTICE_ANSWERS)
  answer?: NoticeAnswer;
}
