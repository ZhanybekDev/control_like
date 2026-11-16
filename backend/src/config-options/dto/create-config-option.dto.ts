import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  MinLength,
} from 'class-validator';
import { CONFIG_CATEGORIES } from '../entities/config-option.entity';
import type { ConfigCategory } from '../entities/config-option.entity';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateConfigOptionDto {
  @IsIn(CONFIG_CATEGORIES)
  category: ConfigCategory;

  @IsOptional()
  @IsInt()
  @Min(1)
  regionId?: number | null;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  value: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  postalIndex?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  /** Перевод названия; пустая строка или `null` — убрать перевод. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  labelRu?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  labelKy?: string | null;
}
