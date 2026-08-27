import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_AUTO_CLOSE_HOURS,
  DEFAULT_WORKDAY_END,
  DEFAULT_WORKDAY_START,
} from './attendance.constants';

/**
 * Настройки учёта рабочего дня.
 *
 * Необязательная переменная без значения **выключает свою проверку целиком** и
 * говорит об этом в логе при старте. Флаг, который невозможно вычислить, никогда не
 * выставляется: он не должен притворяться ни пройденной, ни провалённой проверкой —
 * иначе смена вне офиса выглядит чистой, и это худший вид молчаливого фолбэка.
 */
@Injectable()
export class AttendanceConfig {
  private readonly logger = new Logger(AttendanceConfig.name);

  constructor(private readonly config: ConfigService) {}

  get botToken(): string {
    // Тот же бот, что и весь остальной Control Like: второго не создаём.
    return this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '';
  }

  get officeIp(): string | null {
    const raw = this.config.get<string>('OFFICE_IP');
    return raw === undefined || raw === '' ? null : raw;
  }

  /** Начало рабочего дня как 'ЧЧ:ММ' в местном времени. */
  get workdayStart(): string {
    const raw = this.config.get<string>('WORKDAY_START');
    if (raw === undefined || raw === '') return DEFAULT_WORKDAY_START;
    if (!/^\d{2}:\d{2}$/.test(raw)) {
      throw new Error(
        `WORKDAY_START=${raw} — ожидается формат ЧЧ:ММ, например ${DEFAULT_WORKDAY_START}`,
      );
    }
    return raw;
  }

  /** Конец дня по умолчанию — для подразделений без своего графика. */
  get defaultWorkdayEnd(): string {
    const raw = this.config.get<string>('WORKDAY_END');
    if (raw === undefined || raw === '') return DEFAULT_WORKDAY_END;
    if (!/^\d{2}:\d{2}$/.test(raw)) {
      throw new Error(
        `WORKDAY_END=${raw} — ожидается формат ЧЧ:ММ, например ${DEFAULT_WORKDAY_END}`,
      );
    }
    return raw;
  }

  get autoCloseHours(): number {
    const value =
      this.numberOrNull('AUTO_CLOSE_HOURS') ?? DEFAULT_AUTO_CLOSE_HOURS;
    if (value <= 0) {
      throw new Error(
        `AUTO_CLOSE_HOURS=${value} — ожидается положительное число часов`,
      );
    }
    return value;
  }

  /** Каталог для кадров. Внутри контейнера — том, а не слой образа. */

  /**
   * Каталог кадров. В контейнере это точка монтирования тома `attendance_photos`:
   * без тома кадры жили бы внутри контейнера и исчезали при каждой пересборке —
   * так и было до августа 2026.
   */
  get photoDir(): string {
    return (
      this.config.get<string>('ATTENDANCE_PHOTO_DIR') ??
      '/data/attendance-photos'
    );
  }

  /** Публичный HTTPS-адрес Mini App. Без него бот не ставит кнопку меню. */
  get miniAppUrl(): string | null {
    const raw = this.config.get<string>('ATTENDANCE_MINIAPP_URL');
    return raw === undefined || raw === '' ? null : raw;
  }

  /** Какие проверки выключены и почему — печатается на старте модуля. */
  describeDisabledChecks(): string[] {
    const notes: string[] = [];
    if (this.officeIp === null) {
      notes.push('OFFICE_IP не задан — флаг foreign_ip не вычисляется');
    }
    if (this.miniAppUrl === null) {
      notes.push(
        'ATTENDANCE_MINIAPP_URL не задан — кнопка меню в боте не ставится, отметка доступна только по прямой ссылке',
      );
    }
    return notes;
  }

  logDisabledChecks(): void {
    for (const note of this.describeDisabledChecks()) {
      this.logger.warn(note);
    }
  }

  private numberOrNull(key: string): number | null {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === '') return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      throw new Error(`${key}=${raw} — ожидается число`);
    }
    return value;
  }
}
