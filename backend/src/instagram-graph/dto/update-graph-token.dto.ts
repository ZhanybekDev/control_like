import { IsString, Length } from 'class-validator';
import { TrimmedString } from '../../common/validation';

// Долгоживущий токен Instagram — около двухсот символов. Границы отсекают
// случайную вставку чего-то другого (ID приложения, пустой строки) и абсурдные
// тела запроса, но не пытаются угадать точный формат, который Meta меняет.
const MIN_TOKEN_LENGTH = 20;
const MAX_TOKEN_LENGTH = 1000;

export class UpdateGraphTokenDto {
  @TrimmedString()
  @IsString()
  @Length(MIN_TOKEN_LENGTH, MAX_TOKEN_LENGTH)
  token: string;
}
