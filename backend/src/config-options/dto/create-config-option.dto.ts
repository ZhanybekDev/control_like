import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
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
}
