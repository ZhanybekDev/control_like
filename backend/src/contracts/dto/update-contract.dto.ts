import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeIsoDate } from '../../common/iso-date.constants';
import { IsIsoDate } from '../../common/iso-date.validator';
import {
  CONTRACT_NOTE_MAX_LENGTH,
  CONTRACT_NUMBER_MAX_LENGTH,
} from '../contracts.constants';
import { emptyToNull } from './transforms';

/**
 * Правка контракта. `accountId` здесь нет намеренно: перевесить срок на другого
 * человека — это не правка, а новый контракт, и молчаливая подмена сотрудника
 * стёрла бы историю обоих.
 */
export class UpdateContractDto {
  @Transform(normalizeIsoDate)
  @IsOptional()
  @IsIsoDate()
  startDate?: string;

  @Transform(normalizeIsoDate)
  @IsOptional()
  @IsIsoDate()
  endDate?: string;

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
