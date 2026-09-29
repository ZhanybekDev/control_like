import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { MiniAppConfig } from './miniapp.config';

/**
 * Адрес Mini App для бота и уведомлений. Без зависимостей — его импортируют и
 * чат, и бот, и цикла это не создаёт. Вход в Mini App (обмен подписи Telegram
 * на сессию) — в AuthModule: это вход, а не ссылка.
 */
@Module({
  providers: [MiniAppConfig],
  exports: [MiniAppConfig],
})
export class MiniAppModule implements OnModuleInit {
  private readonly logger = new Logger(MiniAppModule.name);

  constructor(private readonly config: MiniAppConfig) {}

  onModuleInit(): void {
    if (this.config.url !== null) return;
    this.logger.warn(
      'MINIAPP_URL не задан — кнопки меню в боте нет, КПД, задания и чаты доступны только на сайте, «Открыть» под уведомлениями ведёт на сайт',
    );
  }
}
