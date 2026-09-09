import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Настройки КПД.
 *
 * Осталось две: токен бота и адрес Mini App. Всё, что описывало учёт
 * присутствия — офисный IP, границы рабочего дня, каталог кадров, час
 * автозакрытия, — ушло вместе с самим учётом.
 */
@Injectable()
export class KpdConfig {
  private readonly logger = new Logger(KpdConfig.name);

  constructor(private readonly config: ConfigService) {}

  get botToken(): string {
    // Тот же бот, что и весь остальной Control Like: второго не создаём.
    return this.config.get<string>('TELEGRAM_BOT_TOKEN') ?? '';
  }

  /** Публичный HTTPS-адрес Mini App. Без него бот не ставит кнопку меню. */
  get miniAppUrl(): string | null {
    const raw = this.config.get<string>('KPD_MINIAPP_URL');
    return raw === undefined || raw === '' ? null : raw;
  }

  /** Что выключено и почему — печатается на старте модуля. */
  describeDisabledChecks(): string[] {
    if (this.miniAppUrl !== null) return [];
    return [
      'KPD_MINIAPP_URL не задан — кнопка меню в боте не ставится, КПД доступен на сайте и ответом на напоминание',
    ];
  }

  logDisabledChecks(): void {
    for (const note of this.describeDisabledChecks()) {
      this.logger.warn(note);
    }
  }
}
