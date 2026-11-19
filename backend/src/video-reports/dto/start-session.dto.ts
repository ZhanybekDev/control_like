import { IsString, Matches, MaxLength } from 'class-validator';
import {
  CASE_NUMBER_MAX_LENGTH,
  NO_CONTROL_CHARS,
} from '../video-reports.constants';

export class StartSessionDto {
  // Пустой номер — не 400, а 422 сервиса: он проверяется после нормализации,
  // где «   » тоже становится пустым.
  @IsString()
  @MaxLength(CASE_NUMBER_MAX_LENGTH)
  @Matches(NO_CONTROL_CHARS, {
    message: 'номер дела — одна строка без управляющих символов',
  })
  caseNumber: string;
}
