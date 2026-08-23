import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeIsoDate } from '../../common/iso-date.constants';
import { IsIsoDate } from '../../common/iso-date.validator';
import { normalizePin } from '../../common/pin.constants';
import { IsPinWithBirthDate } from '../../common/pin.validator';
import {
  CONTRACT_NOTE_MAX_LENGTH,
  CONTRACT_NUMBER_MAX_LENGTH,
  DISTRICT_MAX_LENGTH,
  FULL_NAME_MAX_LENGTH,
  POSITION_MAX_LENGTH,
} from '../contracts.constants';
import { emptyToNull } from './transforms';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Данные человека вводит кадровик, а не выбирает из списка: контрактника в
 * системе нет и выбирать не из кого.
 *
 * Все пять полей обязательны здесь, хотя в базе `pin` и `district` nullable, —
 * перенесённые из кадрового списка строки без них существуют, но завести НОВУЮ
 * такую нельзя.
 */
export class CreateContractDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(FULL_NAME_MAX_LENGTH)
  fullName: string;

  @Transform(normalizePin)
  @IsPinWithBirthDate()
  pin: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(POSITION_MAX_LENGTH)
  position: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(DISTRICT_MAX_LENGTH)
  district: string;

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
