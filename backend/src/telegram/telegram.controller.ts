import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../auth/decorators/public.decorator';

export interface TelegramBotView {
  // Ссылка на бота, `https://t.me/<bot>`. null, когда бот не настроен, — тогда
  // интерфейс просто не показывает кнопку вместо ссылки на `t.me/undefined`.
  link: string | null;
}

// Ссылка на бота нужна и на публичных страницах (регистрация), и в кабинете,
// поэтому эндпоинт @Public. Секрета в имени бота нет — его и так видит каждый,
// кто открывал бота.
//
// Имя берётся из серверного окружения, а не из VITE_-переменной фронта: иначе
// значение пришлось бы держать в двух местах, и на проде (где .env не
// выкатывается вместе с кодом) ссылка молча пропадала бы.
@Controller('telegram')
export class TelegramController {
  constructor(private readonly config: ConfigService) {}

  @Public()
  @Get('bot')
  bot(): TelegramBotView {
    const username = this.config.get<string>('TELEGRAM_BOT_USERNAME')?.trim();
    return { link: username ? `https://t.me/${username}` : null };
  }
}
