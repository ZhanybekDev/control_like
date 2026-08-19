import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountsService } from '../accounts/accounts.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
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
  constructor(
    private readonly config: ConfigService,
    private readonly accounts: AccountsService,
  ) {}

  @Public()
  @Get('bot')
  bot(): TelegramBotView {
    return { link: this.botLink() };
  }

  /**
   * Персональная ссылка «привязать Telegram» для текущего сотрудника.
   *
   * Человек уже вошёл в систему, поэтому спрашивать его в боте, кто он, незачем:
   * токен в ссылке отвечает на это сам, и привязка проходит одним «Старт».
   *
   * Метод GET, хотя при первом вызове заводит токен: в пределах срока жизни он
   * возвращает тот же самый, поэтому повторный запрос ничего не меняет и не
   * обесценивает ссылку, открытую в соседней вкладке.
   *
   * `null` — бот не настроен либо у логина нет привязанного аккаунта (служебный
   * admin): привязывать в обоих случаях нечего, и кнопки быть не должно.
   */
  @Get('link')
  async personalLink(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TelegramBotView> {
    const base = this.botLink();
    if (base === null) return { link: null };

    const token = await this.accounts.issueTelegramLinkToken(user.username);
    return { link: token === null ? null : `${base}?start=${token}` };
  }

  private botLink(): string | null {
    const username = this.config.get<string>('TELEGRAM_BOT_USERNAME')?.trim();
    return username ? `https://t.me/${username}` : null;
  }
}
