import { NotificationChannelService } from '../notifications/notification-channel.service';
import { ConflictException, Injectable } from '@nestjs/common';
import {
  AccountsService,
  type TelegramPhoneLinkResult,
} from '../accounts/accounts.service';
import { LoginTakenException } from '../accounts/login-taken.exception';
import { PhoneTakenException } from '../accounts/phone-taken.exception';
import { LikesService } from '../likes/likes.service';
import { MonitoringService } from '../monitoring/monitoring.service';
import { SubmissionsService } from '../submissions/submissions.service';
import {
  INSTAGRAM_POST_URL_REGEX,
  INSTAGRAM_USERNAME_REGEX,
} from '../common/instagram.constants';
import { KYRGYZSTAN_PHONE_REGEX } from '../common/phone.constants';
import { normalizeTelegramPhone } from '../common/phone.constants';
import {
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from '../common/telegram.constants';
import {
  formatAccountList,
  formatCheckResult,
  formatNonCommenters,
} from './telegram.formatter';
import { MailingTemplatesService } from '../mailings/mailing-templates.service';
import { reminderValues } from './telegram-reminder.util';

const HELP = [
  'Control Like — бот проверки лайков Instagram.',
  '',
  'Команды:',
  '/add <username> <phone> [@tg] — добавить логин (телефон +996XXXXXXXXX, TG-логин опционально)',
  '/list — показать список логинов',
  '/remove <username> — удалить логин',
  '/check <ссылка> — проверить, кто из списка лайкнул пост',
  '/comments <ссылка> — отметить тех, кто не оставил комментарий (для группы)',
  '/notify <ссылка> — разослать напоминание о посте в личку (кто нажал /start)',
  '/link — привязать этот Telegram к своему профилю (или сменить привязку)',
  '/newpassword <пароль> — сменить свой пароль (сообщение с паролем бот удалит)',
].join('\n');

const ADD_USAGE =
  'Использование: /add <username> <phone> [@tg_username]\nНапример: /add john.doe +996509311322 @john_tg';

export interface NotificationRecipient {
  accountId: number;
  chatId: string | null;
  // Instagram username — for the admin summary / logging.
  username: string;
  text: string;
}

export interface PostNotification {
  // Ошибка ввода (пустая/некорректная ссылка). Если задана — рассылки нет.
  error?: string;
  recipients: NotificationRecipient[];
  // Ярлыки активных аккаунтов, которым нельзя написать (не нажали /start).
  notRegistered: string[];
}

const LINKED_BY_TOKEN_MESSAGE =
  '✅ Telegram привязан. Можно вернуться на сайт — поле заполнится само.';

const LINKED_BY_PHONE_MESSAGE =
  '✅ Готово! Telegram привязан — можно вернуться на сайт. ' +
  'Теперь вам будут приходить напоминания.';

// Запасного пути нет: привязать можно только своим номером или персональной
// ссылкой. Instagram-логины публичны, и привязка по ним отдавала чужой профиль
// любому, кто знает логин. Поэтому текст говорит, что делать, а не «пришлите
// логин».
const PHONE_NOT_FOUND_MESSAGE =
  'Этот номер не нашёлся в списке сотрудников, поэтому привязать Telegram нельзя. ' +
  'Попросите администратора записать этот номер в вашу карточку и снова отправьте /link.';

// Номер есть, но сразу у нескольких действующих сотрудников: по нему закрыт и
// вход, и человек должен узнать, что дело в карточках, а не в его номере.
const PHONE_AMBIGUOUS_MESSAGE =
  'Этот номер записан сразу у нескольких сотрудников, поэтому привязать Telegram ' +
  'по нему нельзя. Попросите администратора исправить карточки, затем снова отправьте /link.';

// Telegram-хэндл становится ключом логина, а этот ключ уже у другого человека:
// привязка отказана целиком, хэндл молча не отбрасывается. Отказ возможен,
// только когда хэндл пришёл (иначе ключ не меняется), но тип его не обещает.
// Что делать дальше, зависит от пути: по номеру — снова /link, по
// персональной ссылке — открыть её на сайте заново (/link повёл бы в привязку
// по номеру, а не по ссылке).
type LinkPath = 'phone' | 'token';

const LOGIN_TAKEN_RETRY: Record<LinkPath, string> = {
  phone: 'и отправьте /link снова',
  token: 'и снова откройте ссылку привязки на сайте',
};

function loginTakenMessage(
  telegramUsername: string | undefined,
  path: LinkPath,
): string {
  const handle = telegramUsername
    ? ` @${normalizeTelegramUsername(telegramUsername)}`
    : '';
  return (
    `Ваш Telegram-username${handle} совпадает с логином другого сотрудника, ` +
    'поэтому привязка не выполнена. ' +
    `Смените или уберите username в настройках Telegram ${LOGIN_TAKEN_RETRY[path]}, ` +
    'либо обратитесь к администратору.'
  );
}

@Injectable()
export class TelegramCommandsService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly likes: LikesService,
    private readonly monitoring: MonitoringService,
    private readonly submissions: SubmissionsService,
    private readonly templates: MailingTemplatesService,
    private readonly channels: NotificationChannelService,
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
      if (error instanceof PhoneTakenException) {
        return `Номер ${phone} уже у другого действующего сотрудника.`;
      }
      // Раньше общей ветки: ключ занят чужим Telegram-хэндлом или логином без
      // карточки, и «уже в списке» отправило бы искать несуществующую карточку.
      if (error instanceof LoginTakenException) {
        return `Логин @${telegramUsername ?? username} уже занят другим сотрудником.`;
      }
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

  // Шаг 1 регистрации: просим поделиться номером (кнопка — на уровне бота).
  startPromptText(): string {
    return 'Здравствуйте! Чтобы привязать Telegram, поделитесь своим номером телефона кнопкой ниже 👇';
  }

  // /link — тот же путь, что и регистрация, но вызванный осознанно: сменить
  // привязку или привязать Telegram, когда /start до неё не доводит (у админов
  // он показывает справку). Без этой команды у них нет способа задать Telegram
  // вообще: полей для ручного ввода в интерфейсе больше нет.
  linkPromptText(): string {
    return 'Привязка Telegram к профилю.\nПоделитесь своим номером телефона кнопкой ниже 👇';
  }

  /**
   * Привязка по токену персональной ссылки — самый короткий путь.
   *
   * Ссылку получает уже авторизованный сотрудник, поэтому токен и есть ответ на
   * вопрос «кого привязывать»: ни номера, ни логина не спрашиваем, привязка
   * проходит одним нажатием «Старт».
   *
   * `null` — токен не наш (или просрочен): вызывающий код тогда идёт прежним
   * путём заявки с сайта. `ok: false` — токен наш, но Telegram-хэндл совпал с
   * чужим ключом логина: не `null`, иначе бот принял бы токен за заявку.
   */
  async linkByToken(
    token: string,
    chatId: number,
    telegramUsername?: string,
  ): Promise<{ ok: boolean; message: string } | null> {
    try {
      const account = await this.accounts.linkTelegramChatByToken(
        token,
        String(chatId),
        telegramUsername,
      );
      if (!account) return null;
      return { ok: true, message: LINKED_BY_TOKEN_MESSAGE };
    } catch (error) {
      if (error instanceof LoginTakenException) {
        return {
          ok: false,
          message: loginTakenMessage(telegramUsername, 'token'),
        };
      }
      throw error;
    }
  }

  /**
   * Привязка Telegram по одному лишь номеру, без вопроса про Instagram.
   *
   * Номер приходит кнопкой, а не набором руками, и однозначно указывает на
   * сотрудника — по нему же человек входит в систему. Instagram-логин на этом
   * шаге спрашивали зря: его надо вспомнить и написать без опечатки, а при
   * промахе бот отвечал «логин не найден», и человек застревал.
   *
   * `linked: false` — не привязали, и `message` объясняет, что делать: номера
   * нет в карточке или он у нескольких — чинит администратор; Telegram-хэндл
   * совпал с чужим ключом логина — человек меняет хэндл. Запасного пути по
   * Instagram-логину нет: логины публичны, привязка по ним захватывала чужой
   * профиль.
   */
  async linkByPhone(
    phone: string,
    chatId: number,
    telegramUsername?: string,
  ): Promise<{ linked: boolean; message: string }> {
    let result: TelegramPhoneLinkResult;
    try {
      result = await this.accounts.linkTelegramChatByPhone(
        normalizeTelegramPhone(phone),
        String(chatId),
        telegramUsername,
      );
    } catch (error) {
      if (error instanceof LoginTakenException) {
        return {
          linked: false,
          message: loginTakenMessage(telegramUsername, 'phone'),
        };
      }
      throw error;
    }
    if (result.outcome === 'linked') {
      return { linked: true, message: LINKED_BY_PHONE_MESSAGE };
    }
    return {
      linked: false,
      message:
        result.outcome === 'ambiguous'
          ? PHONE_AMBIGUOUS_MESSAGE
          : PHONE_NOT_FOUND_MESSAGE,
    };
  }

  // Prompt shown after a web-form applicant presses Start on the deep link: we
  // ask for their phone via the share-contact button, then complete on receipt.
  handshakePromptText(): string {
    return 'Чтобы подтвердить заявку, поделитесь своим номером телефона кнопкой ниже 👇';
  }

  // Web-form deep-link handshake: the applicant filled the form on the site,
  // pressed Start on the returned link (`?start=<token>`) and shared their phone.
  // Saves that phone as the account's contact and moves the submission into the
  // moderation queue. `ok` is false for an unknown/expired token (or a replay).
  async completeTelegramHandshake(
    token: string,
    chatId: number,
    phone: string,
  ): Promise<{ ok: boolean; message: string }> {
    const result = await this.submissions.linkTelegram(token, chatId, phone);
    if (result.outcome === 'unknown_token') {
      return {
        ok: false,
        message:
          'Ссылка недействительна или заявка уже подтверждена. Если это ошибка — отправьте заявку на сайте заново.',
      };
    }
    if (result.outcome === 'foreign_phone') {
      return {
        ok: false,
        message:
          'Подтвердить заявку можно только с кыргызского номера +996… — с ним вы будете входить в систему.',
      };
    }
    if (result.outcome === 'phone_taken') {
      return {
        ok: false,
        message:
          'Этот номер уже записан у действующего сотрудника, а номер — ключ входа в систему. Подтвердите заявку со своего номера или обратитесь к администратору.',
      };
    }
    if (result.outcome === 'already_submitted') {
      return {
        ok: false,
        message:
          'С этим номером уже есть другая заявка — она ждёт проверки администратором, подтверждать эту не нужно. Если ту заявку подавали не вы, обратитесь к администратору.',
      };
    }
    return {
      ok: true,
      message:
        '✅ Заявка подтверждена. После проверки администратором аккаунт добавят в список.',
    };
  }

  // Готовит рассылку напоминания о посте: список получателей (активные аккаунты,
  // нажавшие /start) с персональным текстом + те, кому нельзя написать.
  async buildPostNotification(arg: string): Promise<PostNotification> {
    const url = (arg ?? '').trim();
    if (!url) {
      return {
        error: 'Использование: /notify <ссылка на пост>',
        recipients: [],
        notRegistered: [],
      };
    }
    if (!INSTAGRAM_POST_URL_REGEX.test(url)) {
      return {
        error:
          'Это не похоже на ссылку на пост Instagram (нужна форма https://www.instagram.com/p/XXXX/).',
        recipients: [],
        notRegistered: [],
      };
    }

    const active = (await this.accounts.findAll()).filter((a) => a.isActive);
    const reachable = await this.channels.reachableAccountIds(
      active.map((account) => account.id),
    );
    const recipients: NotificationRecipient[] = [];
    const notRegistered: string[] = [];
    for (const account of active) {
      if (account.telegramChatId || reachable.has(account.id)) {
        recipients.push({
          accountId: account.id,
          chatId: account.telegramChatId,
          username: account.username,
          text: this.templates.render(
            'mail.likes',
            reminderValues(url, account.fullName),
          ),
        });
      } else {
        notRegistered.push(`@${account.telegramUsername ?? account.username}`);
      }
    }
    return { recipients, notRegistered };
  }
}
