import { ConflictException, Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService } from '../likes/likes.service';
import {
  INSTAGRAM_POST_URL_REGEX,
  INSTAGRAM_USERNAME_REGEX,
} from '../common/instagram.constants';
import { formatAccountList, formatCheckResult } from './telegram.formatter';

const HELP = [
  'Control Like — бот проверки лайков Instagram.',
  '',
  'Команды:',
  '/add <username> — добавить логин в список',
  '/list — показать список логинов',
  '/remove <username> — удалить логин',
  '/check <ссылка> — проверить, кто из списка лайкнул пост',
].join('\n');

@Injectable()
export class TelegramCommandsService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly likes: LikesService,
  ) {}

  helpText(): string {
    return HELP;
  }

  async handleAdd(arg: string): Promise<string> {
    const username = (arg ?? '').trim().toLowerCase();
    if (!username) {
      return 'Использование: /add <username>';
    }
    if (!INSTAGRAM_USERNAME_REGEX.test(username)) {
      return 'Некорректный username. Разрешены буквы, цифры, точки и подчёркивания (до 30 символов).';
    }
    try {
      const created = await this.accounts.create({ username });
      return `✅ Добавлен @${created.username}`;
    } catch (error) {
      if (error instanceof ConflictException) {
        return `@${username} уже в списке`;
      }
      throw error;
    }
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
