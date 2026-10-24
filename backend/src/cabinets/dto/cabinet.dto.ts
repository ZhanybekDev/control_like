import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { TrimmedString, WhenPresent } from '../../common/validation';

export const MAX_CABINET_NUMBER = 20;
export const MAX_CABINET_NAME = 120;

export class CreateCabinetDto {
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CABINET_NUMBER)
  number: string;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CABINET_NAME)
  name: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  parentId?: number | null;
}

export class UpdateCabinetDto {
  @WhenPresent()
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CABINET_NUMBER)
  number?: string;

  @WhenPresent()
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CABINET_NAME)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  parentId?: number | null;
}

export interface CabinetResponse {
  id: number;
  number: string;
  name: string;
  /** Сколько сотрудников сидит в кабинете — видно, кого затронет правка. */
  memberCount: number;
  parentId: number | null;
}
