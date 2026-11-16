import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Новый блок: руководство или подразделение. Территориальный — только сидом. */
export class CreateOrgUnitDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Название блока обязательно' })
  @MaxLength(200)
  name: string;

  @IsIn(['leadership', 'unit'], {
    message: 'Вид блока — руководство или подразделение',
  })
  kind: 'leadership' | 'unit';

  /** Должности блока — значения справочника «Конфигурация → Должность». */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  positions?: string[];

  /** «Всё подразделение» — значения справочника подразделений. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  subdivisions?: string[];

  /** Вышестоящий блок; `null` — вершина. */
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'parentId — число или null' })
  @Min(1)
  parentId: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'Штат — целое число' })
  @Min(0)
  staffQuota?: number | null;

  /** Функциональные обязанности; пустой текст или `null` — очистить. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString({ message: 'Обязанности — текст' })
  @MaxLength(5000, { message: 'Обязанности — не длиннее 5000 знаков' })
  duties?: string | null;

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

/** Правка блока: любое из полей. */
export class UpdateOrgUnitDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Название блока обязательно' })
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(['leadership', 'unit'], {
    message: 'Вид блока — руководство или подразделение',
  })
  kind?: 'leadership' | 'unit';

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'parentId — число или null' })
  @Min(1)
  parentId?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  positions?: string[];

  /** «Всё подразделение» — значения справочника подразделений. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  subdivisions?: string[];

  @IsOptional()
  @IsInt({ message: 'Порядок — целое число' })
  sortOrder?: number;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: 'Штат — целое число' })
  @Min(0)
  staffQuota?: number | null;

  /** Функциональные обязанности; пустой текст или `null` — очистить. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trim)
  @IsString({ message: 'Обязанности — текст' })
  @MaxLength(5000, { message: 'Обязанности — не длиннее 5000 знаков' })
  duties?: string | null;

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

/** Посадить людей в блок (из другого блока — переносом). */
export class AddOrgUnitMembersDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Выберите хотя бы одного человека' })
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  accountIds: number[];
}
