import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

// Сколько попыток подряд без успешного входа допускается по одному номеру и на
// какое окно.
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;

export const TOO_MANY_LOGIN_ATTEMPTS_MESSAGE =
  'Слишком много попыток входа. Попробуйте через 15 минут.';

// Машиночитаемая причина в теле 429: интерфейс отличает по ней этот лимит (ждать
// 15 минут) от глобального троттлера (ждать минуту) и показывает свой текст на
// языке пользователя.
export const LOGIN_RATE_LIMITED = 'LOGIN_RATE_LIMITED';

interface AttemptWindow {
  attempts: number;
  startedAt: number;
}

/**
 * Лимит попыток входа — по номеру телефона, в памяти процесса.
 *
 * По номеру, а не по IP: `trust proxy` не настроен, и все запросы приходят с
 * адреса nginx — пер-IP лимит был бы общим на всю организацию, и утренний вход
 * упёрся бы в него. Бэкенд один, сброс счётчиков при перезапуске приемлем.
 *
 * Попытка засчитывается в момент начала (`consume`), а не по итогу проверки
 * пароля: проверка асинхронная, и пачка одновременных запросов, пока ни одна
 * неудача ещё не записана, целиком прошла бы проверку лимита. Успешный вход
 * обнуляет счётчик, поэтому по смыслу он по-прежнему считает неудачи подряд.
 *
 * Считаются и номера, которых нет в базе: иначе неизвестный номер отвечал бы
 * 401 там, где известный после десяти неудач отвечает 429, — по разнице ответов
 * можно было бы узнать, чей номер заведён. Поэтому при каждой попытке истёкшие
 * окна вычищаются — перебор чужих номеров не растит карту без предела.
 *
 * Время — параметром методов, а не зависимостью конструктора: параметр без
 * токена Nest разрешить не смог бы, и модуль не поднялся бы.
 */
@Injectable()
export class LoginAttemptLimiter {
  private readonly windows = new Map<string, AttemptWindow>();

  /**
   * Засчитывает попытку входа по номеру или отвечает 429, если лимит окна уже
   * исчерпан. Синхронный: вызывается до первого `await` проверки.
   */
  consume(phone: string, now: Date = new Date()): void {
    const at = now.getTime();
    this.evictExpired(at);
    const window = this.windows.get(phone);
    if (window === undefined) {
      this.windows.set(phone, { attempts: 1, startedAt: at });
      return;
    }
    if (window.attempts >= LOGIN_MAX_FAILURES) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: LOGIN_RATE_LIMITED,
          message: TOO_MANY_LOGIN_ATTEMPTS_MESSAGE,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    window.attempts += 1;
  }

  /** Успешный вход сбрасывает счётчик номера. */
  recordSuccess(phone: string): void {
    this.windows.delete(phone);
  }

  /** Сколько номеров сейчас отслеживается — для проверки очистки. */
  get trackedCount(): number {
    return this.windows.size;
  }

  private evictExpired(at: number): void {
    for (const [phone, window] of this.windows) {
      if (at - window.startedAt >= LOGIN_FAILURE_WINDOW_MS) {
        this.windows.delete(phone);
      }
    }
  }
}
