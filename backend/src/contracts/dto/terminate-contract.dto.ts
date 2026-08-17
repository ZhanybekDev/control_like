import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeIsoDate } from '../../common/iso-date.constants';
import { IsIsoDate } from '../../common/iso-date.validator';
import { TERMINATION_REASON_MAX_LENGTH } from '../contracts.constants';
import { emptyToNull } from './transforms';

/**
 * Досрочное расторжение. Дата обязательна: «расторгнут» без числа не отвечает на
 * вопрос, до какого дня человек работал по этому договору, — а именно этим
 * числом освобождается остаток периода под следующий контракт.
 */
export class TerminateContractDto {
  @Transform(normalizeIsoDate)
  @IsIsoDate()
  terminatedOn: string;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(TERMINATION_REASON_MAX_LENGTH)
  terminationReason?: string | null;
}
