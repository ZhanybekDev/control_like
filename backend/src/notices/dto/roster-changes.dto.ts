import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** В ПССИ сотни человек не бывает — предел от мусора, а не от жизни. */
const MAX_ITEMS = 500;
const MAX_TEXT = 255;

export class SecondedMarkDto {
  @IsInt()
  @Min(1)
  accountId!: number;

  /** Куда откомандирован (у прикомандированного к нам — откуда). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  pssiName!: string;
}

export class AddedPersonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  fullName!: string;

  /** Значение справочника должностей, как его хранит карточка. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  position!: string;

  @ValidateIf((_, value) => value !== null)
  @Matches(/^\+996\d{9}$/, { message: 'Телефон в формате +996XXXXXXXXX' })
  phone!: string | null;
}

/** Правки старшего к списку его ПССИ — то же, что ушло в скачанный Word. */
export class RosterChangesDto {
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @IsInt({ each: true })
  removed!: number[];

  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => SecondedMarkDto)
  seconded!: SecondedMarkDto[];

  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => AddedPersonDto)
  added!: AddedPersonDto[];
}
