import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { TrimmedString } from '../../common/validation';
import {
  LOCALITY_MAX_LENGTH,
  NO_CONTROL_CHARS,
  REGION_MAX_LENGTH,
  STREET_MAX_LENGTH,
} from '../video-reports.constants';

const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
// Точность геопозиции в метрах: дальше десятков километров это уже не
// координата выезда, а догадка по IP.
const MAX_ACCURACY_M = 100_000;

const SINGLE_LINE = {
  message: '$property — одна строка без управляющих символов',
};

/**
 * Число из поля multipart. Поля формы приходят строками, а глобальный
 * `ValidationPipe` неявного приведения не делает. Не `@Type(() => Number)`:
 * тот превращает пустую строку в 0 — в координату посреди океана, — а пустое
 * поле здесь ошибка, а не ноль.
 */
const NumericField = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  );

/**
 * Поля видеоотчёта, пришедшие вместе с файлом. Номера дела здесь нет: дело
 * берётся из подписанной сессии записи, и лишнее поле `caseNumber` отбивает
 * `forbidNonWhitelisted` (400) — подменить дело после старта нельзя.
 */
export class SubmitVideoReportDto {
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(REGION_MAX_LENGTH)
  @Matches(NO_CONTROL_CHARS, SINGLE_LINE)
  region: string;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(LOCALITY_MAX_LENGTH)
  @Matches(NO_CONTROL_CHARS, SINGLE_LINE)
  locality: string;

  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(STREET_MAX_LENGTH)
  @Matches(NO_CONTROL_CHARS, SINGLE_LINE)
  street: string;

  // Здесь проверяется только формат координат: пусто, вне диапазона или
  // широта без долготы — 400. Отсутствие координат — бизнес-правило, его
  // отбивает сервис (422 `POSITION_REQUIRED`) до перекодирования: по коду
  // интерфейс объясняет, как включить геопозицию.
  // Координаты — парой: широта без долготы на карте не показать.
  @ValidateIf(
    (dto: SubmitVideoReportDto) =>
      dto.latitude !== undefined || dto.longitude !== undefined,
  )
  @NumericField()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-MAX_LATITUDE)
  @Max(MAX_LATITUDE)
  latitude?: number;

  @ValidateIf(
    (dto: SubmitVideoReportDto) =>
      dto.latitude !== undefined || dto.longitude !== undefined,
  )
  @NumericField()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-MAX_LONGITUDE)
  @Max(MAX_LONGITUDE)
  longitude?: number;

  @IsOptional()
  @NumericField()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_ACCURACY_M)
  accuracyM?: number;
}
