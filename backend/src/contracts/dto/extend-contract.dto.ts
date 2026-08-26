import { IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  CONTRACT_NOTE_MAX_LENGTH,
  CONTRACT_NUMBER_MAX_LENGTH,
} from '../contracts.constants';

/**
 * Продление контракта: меняется только срок.
 *
 * Данных человека здесь нет намеренно — договор тот же, и заводить сотрудника
 * заново незачем. Именно из-за этого прежняя форма продления не отправлялась у
 * контрактов без ПИНа: она требовала данные, которых в системе никогда не было.
 */
export class ExtendContractDto {
  @IsISO8601({ strict: true })
  newEndDate: string;

  // Номер дополнительного соглашения. Номер основного договора не трогаем.
  @IsOptional()
  @IsString()
  @MaxLength(CONTRACT_NUMBER_MAX_LENGTH)
  number?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(CONTRACT_NOTE_MAX_LENGTH)
  note?: string | null;
}
