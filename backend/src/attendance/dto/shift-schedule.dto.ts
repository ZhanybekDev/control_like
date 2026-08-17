import { Type } from 'class-transformer';
import { IsInt, IsString, Matches, Max, Min } from 'class-validator';

// Формат времени проверяется и здесь, и в сервисе: DTO ловит запрос от интерфейса,
// сервис — любой другой вызов.
const TIME_MESSAGE = 'Время указывается как ЧЧ:ММ, например 09:00.';

export class ShiftScheduleDto {
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: TIME_MESSAGE })
  workdayStart: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: TIME_MESSAGE })
  workdayEnd: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  autoCloseHours: number;
}
