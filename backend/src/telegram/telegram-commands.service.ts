import { ConflictException, Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService } from '../likes/likes.service';
import { MonitoringService } from '../monitoring/monitoring.service';
import {
  INSTAGRAM_POST_URL_REGEX,
  INSTAGRAM_USERNAME_REGEX,
} from '../common/instagram.constants';
import { KYRGYZSTAN_PHONE_REGEX } from '../common/phone.constants';
import {
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from '../common/telegram.constants';
import {
  formatAccountList,
  formatCheckResult,
  formatNonCommenters,
} from './telegram.formatter';

const HELP = [
  'Control Like — бот проверки лайков Instagram.',
  '',
  'Команды:',
  '/add <username> <phone> [@tg] — добавить логин (телефон +996XXXXXXXXX, TG-логин опционально)',
  '/list — показать список логинов',
  '/remove <username> — удалить логин',
  '/check <ссылка> — проверить, кто из списка лайкнул пост',
  '/comments <ссылка> — отметить тех, кто не оставил комментарий (для группы)',
].join('\n');

const ADD_USAGE =
  'Использование: /add <username> <phone> [@tg_username]\nНапример: /add john.doe +996509311322 @john_tg';

@Injectable()
export class TelegramCommandsService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly likes: LikesService,
    private readonly monitoring: MonitoringService,
  ) {}

  helpText(): string {
    return HELP;
  }

  async handleAdd(arg: string): Promise<string> {
    const tokens = (arg ?? '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 2) {
      return ADD_USAGE;
    }
    const username = tokens[0].toLowerCase();
    let rest = tokens.slice(1);

    // Опциональный TG-логин — только если последний токен начинается с '@'.
    let telegramUsername: string | undefined;
    const last = rest[rest.length - 1];
    if (last.startsWith('@')) {
      const normalized = normalizeTelegramUsername(last);
      if (!TELEGRAM_USERNAME_REGEX.test(normalized)) {
        return 'Некорректный Telegram-логин. Разрешены латинские буквы, цифры и подчёркивания (5–32 символа).';
      }
      telegramUsername = normalized;
      rest = rest.slice(0, -1);
    }

    // Оставшиеся токены — телефон; стрипаем дефисы/скобки, склеиваем пробелы.
    const phone = rest.join('').replace(/[()-]/g, '');
    if (!phone) {
      return ADD_USAGE;
    }
    if (!INSTAGRAM_USERNAME_REGEX.test(username)) {
      return 'Некорректный username. Разрешены буквы, цифры, точки и подчёркивания (до 30 символов).';
    }
    if (!KYRGYZSTAN_PHONE_REGEX.test(phone)) {
      return 'Некорректный телефон. Нужен формат +996XXXXXXXXX (+996 и 9 цифр).';
    }
    try {
      const created = await this.accounts.create({
        username,
        phone,
        ...(telegramUsername ? { telegramUsername } : {}),
      });
      return `✅ Добавлен @${created.username}`;
    } catch (error) {
      if (error instanceof ConflictException) {
        return `@${username} уже в списке`;
      }
      throw error;
    }
  }

  async handleComments(arg: string): Promise<string> {
    const url = (arg ?? '').trim();
    if (!url) {
      return 'Использование: /comments <ссылка на пост>';
    }
    if (!INSTAGRAM_POST_URL_REGEX.test(url)) {
      return 'Это не похоже на ссылку на пост Instagram (нужна форма https://www.instagram.com/p/XXXX/).';
    }
    const result = await this.monitoring.getNonCommenters(url);
    return formatNonCommenters(result);
  }

  async handleList(): Promise<string> {
    const accounts = await this.accounts.findAll();
    return formatAccountList(accounts);
  }

  async handleRemove(arg: string): Promise<string> {
    const username = (arg ?? '').trim().toLowerCase();
    if (!username) {
      return 'Использование: /remove <username>';
    }
    const accounts = await this.accounts.findAll();
    const found = accounts.find((a) => a.username === username);
    if (!found) {
      return `@${username} не найден в списке`;
    }
    await this.accounts.remove(found.id);
    return `🗑 Удалён @${username}`;
  }

  async handleCheck(arg: string): Promise<string> {
    const url = (arg ?? '').trim();
    if (!url) {
      return 'Использование: /check <ссылка на пост>';
    }
    if (!INSTAGRAM_POST_URL_REGEX.test(url)) {
      return 'Это не похоже на ссылку на пост Instagram (нужна форма https://www.instagram.com/p/XXXX/).';
    }
    try {
      const result = await this.likes.check(url);
      return formatCheckResult(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'неизвестная ошибка';
      return `⚠️ Не удалось проверить: ${message}`;
    }
  }
}
