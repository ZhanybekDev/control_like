import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsIsoDate } from '../../common/iso-date.validator';
import { normalizeIsoDate } from '../../common/iso-date.constants';
import { TrimmedString } from '../../common/validation';
import {
  ADMIN_PAGE_DEFAULT,
  ADMIN_PAGE_MAX,
  CASE_NUMBER_MAX_LENGTH,
} from '../video-reports.constants';

// Подразделение сотрудника — значение из справочника, длиннее не бывает.
const PSSI_MAX_LENGTH = 255;

export class OwnDayQuery {
  @IsOptional()
  @Transform(normalizeIsoDate)
  @IsIsoDate()
  day?: string;
}

/** Фильтры, общие для списка руководства и карты выездов. */
export class VideoReportFilterQuery {
  /** Номер дела в любом написании — нормализуется так же, как при записи. */
  @IsOptional()
  @IsString()
  @MaxLength(CASE_NUMBER_MAX_LENGTH)
  case?: string;

  @IsOptional()
  @TrimmedString()
  @IsString()
  @MaxLength(PSSI_MAX_LENGTH)
  pssi?: string;
}

export class ListVideoReportsQuery extends VideoReportFilterQuery {
  @IsOptional()
  @Transform(normalizeIsoDate)
  @IsIsoDate()
  day?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  accountId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ADMIN_PAGE_MAX)
  limit: number = ADMIN_PAGE_DEFAULT;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset: number = 0;
}

/** Карта — всегда за один день: без дня это была бы вся история выездов. */
export class VideoVisitMapQuery extends VideoReportFilterQuery {
  @Transform(normalizeIsoDate)
  @IsIsoDate()
  day: string;
}

export class SetCaseClosedDto {
  @IsBoolean()
  closed: boolean;
}
