import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeIsoDate } from '../../common/iso-date.constants';
import { IsIsoDate } from '../../common/iso-date.validator';
import {
  CONTRACT_NOTE_MAX_LENGTH,
  CONTRACT_NUMBER_MAX_LENGTH,
} from '../contracts.constants';
import { emptyToNull } from './transforms';

export class CreateContractDto {
  // Сотрудник, а не ФИО с ПИНом: человек уже заведён в «Пользователях», и копия
  // его данных в контракте разошлась бы с оригиналом.
  @IsInt()
  @IsPositive()
  accountId: number;

  @Transform(normalizeIsoDate)
  @IsIsoDate()
  startDate: string;

  @Transform(normalizeIsoDate)
  @IsIsoDate()
  endDate: string;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(CONTRACT_NUMBER_MAX_LENGTH)
  number?: string | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(CONTRACT_NOTE_MAX_LENGTH)
  note?: string | null;
}
