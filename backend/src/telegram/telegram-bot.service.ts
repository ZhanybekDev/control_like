import { NotificationChannelService } from '../notifications/notification-channel.service';
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot, type Context, InlineKeyboard, Keyboard } from 'grammy';
import type { MenuButton } from 'grammy/types';
import { TelegramCommandsService } from './telegram-commands.service';
import { COMMAND_LANGUAGE_CODES, EMPLOYEE_COMMANDS } from './bot-commands';
import { KpdFollowupService } from '../kpd/kpd-followup.service';
import { MiniAppConfig } from '../miniapp/miniapp.config';
import * as ruKpdTexts from '../kpd/kpd.texts';
import type { KpdTexts } from '../common/i18n/kpd-texts';
import {
  FundReceiptsService,
  type ReceiptOutcome,
} from '../fund/fund-receipts.service';
import { UsersService } from '../users/users.service';
import { AccountsService } from '../accounts/accounts.service';
import { chatTexts } from '../common/i18n/chat-texts';
import {
  CYRILLIC_PASSWORD_COMMAND,
  PASSWORD_CHANGED,
  PASSWORD_CHANGED_BUT_KEPT,
  PASSWORD_IN_GROUP,
  PASSWORD_NO_ACCOUNT,
  PASSWORD_NO_LOGIN,
  PASSWORD_TOO_OFTEN,
  PasswordAttemptLimiter,
  parseNewPassword,
} from './password-command';

// Тот же порядок, что у рассылки: кнопки расставляются такими же запросами к
// Bot API и упираются в тот же лимит.
const MENU_BUTTON_DELAY_MS = 50;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private bot?: Bot;
  private allowedUsers = new Set<number>();
  private allowedUsernames = new Set<string>();
  private allowedGroups = new Set<number>();
  // Chat ids that shared a phone and are now expected to send their Instagram
  // login (registration step 2). In-memory — reset on restart is harmless.
  private awaitingLogin = new Set<number>();
  // chat id → web-form deep-link token, set after `/start <token>` while we wait
  // for the applicant to share their phone (which completes the handshake).
  private pendingHandshake = new Map<number, string>();
  // Нужен для скачивания присланных файлов: ссылка Telegram содержит токен.
  // Держим его в телеграм-слое, чтобы доменные модули о нём не знали.
  private botToken = '';

  constructor(
    private readonly config: ConfigService,
    private readonly commands: TelegramCommandsService,
    private readonly fundReceipts: FundReceiptsService,
    private readonly miniApp: MiniAppConfig,
    private readonly kpdFollowup: KpdFollowupService,
    private readonly users: UsersService,
    private readonly accounts: AccountsService,
    private readonly channels: NotificationChannelService,
  ) {}

  // Живёт в сервисе, а не в модуле: счётчик нужен на весь процесс, и переживать
  // перерегистрацию хендлеров ему не требуется.
  private readonly passwordAttempts = new PasswordAttemptLimiter();

  onModuleInit(): void {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.',
      );
      return;
    }
    this.botToken = token;

    this.allowedUsers = this.parseIds(
      this.config.get<string>('TELEGRAM_ALLOWED_IDS'),
    );
    this.allowedUsernames = this.parseUsernames(
      this.config.get<string>('TELEGRAM_ALLOWED_USERNAMES'),
    );
    this.allowedGroups = this.parseIds(
      this.config.get<string>('TELEGRAM_ALLOWED_GROUP_IDS'),
    );
    if (this.allowedUsers.size === 0 && this.allowedUsernames.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_IDS and TELEGRAM_ALLOWED_USERNAMES are empty — management commands will reject every user.',
      );
    }
    if (this.allowedGroups.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_GROUP_IDS is empty — /comments will be rejected in every group.',
      );
    }

    const bot = new Bot(token);
    this.registerCommands(bot);
    bot.catch((err) => this.logger.error('grammY error', err));

    // start() resolves only when the bot stops — must NOT be awaited here.
    void bot.start();
    this.bot = bot;
    this.logger.log('Telegram bot started (long polling).');

    // Дефолтная кнопка — для чатов, где своей ещё нет (новый сотрудник до
    // первого /start). Всем остальным она не видна, поэтому следом идёт
    // раскатка по чатам; дальше кнопку освежают /start и /day.
    void this.setMenuButton(bot);
    void this.syncMenuButtons(bot);
    void this.setEmployeeCommands(bot);
  }

  /**
   * Команды сотрудника в меню бота: `/day` и `/chat` открывают Mini App сразу
   * на КПД и на чатах, остальное — кнопкой меню «Открыть».
   * Список живёт на стороне Telegram, как и кнопка, поэтому ставится при
   * каждом старте — любой бот (боевой, тестовый) получает его из кода.
   */
  private async setEmployeeCommands(bot: Bot): Promise<void> {
    for (const [language, commands] of Object.entries(EMPLOYEE_COMMANDS)) {
      const languageCode =
        COMMAND_LANGUAGE_CODES[language as keyof typeof COMMAND_LANGUAGE_CODES];
      try {
        await bot.api.setMyCommands([...commands], {
          scope: { type: 'all_private_chats' },
          ...(languageCode ? { language_code: languageCode } : {}),
        });
      } catch (cause) {
        // Меню — удобство: старт бота из-за него не валят, но и не молчат.
        this.logger.warn(
          `Команды бота (${language}) не зарегистрированы: ${String(cause)}`,
        );
      }
    }
  }

  /**
   * Кнопка меню «Открыть» — Mini App с КПД, заданиями и чатами.
   *
   * Без `chat_id` ставится кнопка по умолчанию — она применяется только к чатам,
   * где своей кнопки нет. Проверено на живом Bot API: у бота с правильной
   * дефолтной кнопкой 43 из 45 сотрудников всё равно видели старую, потому что
   * кнопка чата перекрывает дефолтную и живёт, пока её не перезапишут. Поэтому
   * рабочая кнопка ставится каждому чату поимённо.
   */
  private async setMenuButton(
    bot: Bot,
    chatId?: number,
    // Подпись кнопки — на языке владельца чата. Для общей кнопки (без чата)
    // языка нет и быть не может: она одна на всех, и это русский.
    texts: KpdTexts = ruKpdTexts,
  ): Promise<boolean> {
    const url = this.miniApp.url;
    // Без адреса кнопку не убирают, а возвращают к списку команд. Просто выйти
    // отсюда мало: кнопка живёт на стороне Telegram, переживает и деплой, и
    // выключение Mini App, и молчание оставило бы сотруднику ссылку на страницу,
    // которой больше нет. Причина пустого адреса уже названа в логе MiniAppModule.
    const menuButton: MenuButton = url
      ? { type: 'web_app', text: texts.BOT_MENU_BUTTON, web_app: { url } }
      : { type: 'commands' };
    try {
      await bot.api.setChatMenuButton({
        ...(chatId === undefined ? {} : { chat_id: chatId }),
        menu_button: menuButton,
      });
      return true;
    } catch (cause) {
      // Кнопка — удобство, а не обязанность бота: падать из-за неё нельзя.
      // Причина каждой неудачи — в debug, а на виду сводка от вызывающего:
      // при раскатке по всему штату отказы идут десятками (чат заведён в базе,
      // но с ботом человек не переписывался), и warn на каждый прячет
      // остальной лог старта.
      this.logger.debug(
        `Не удалось поставить кнопку меню в чате ${chatId ?? 'по умолчанию'}: ${String(cause)}`,
      );
      return false;
    }
  }

  /**
   * Раскатка кнопки меню по всем привязанным чатам при старте.
   *
   * Кнопка чата перекрывает дефолтную и меняется только по запросу к Bot API —
   * сама она за кодом не следует. Так и вышло при переходе с учёта присутствия
   * на КПД: адрес Mini App сменился, дефолтная кнопка обновилась, а у 43 из 45
   * сотрудников осталась персональная кнопка на удалённый /checkin, и открывался
   * пустой экран. Дожидаться, пока каждый напишет /start, — значит оставить их
   * с нерабочей кнопкой навсегда, поэтому адрес разъезжается при старте
   * процесса: деплой выкатывает и код, и кнопку.
   */
  private async syncMenuButtons(bot: Bot): Promise<void> {
    let chats: { chatId: number; texts: KpdTexts }[];
    try {
      chats = await this.kpdFollowup.chatsForMenuButton();
    } catch (cause) {
      // Кнопка — удобство: за неё не валят старт бота, но и молча её терять
      // нельзя, иначе следующий разъезд адреса опять найдут только сотрудники.
      this.logger.warn(
        `Кнопку меню не раскатать — список чатов не получен: ${String(cause)}`,
      );
      return;
    }

    if (chats.length === 0) return;

    let updated = 0;
    for (const chat of chats) {
      if (await this.setMenuButton(bot, chat.chatId, chat.texts)) {
        updated += 1;
      }
      // Тот же интервал, что у веерной рассылки: лимит Telegram общий на бота,
      // и упереться в 429 на старте — потерять часть кнопок молча.
      await sleep(MENU_BUTTON_DELAY_MS);
    }

    const failed = chats.length - updated;
    const summary = `Кнопка меню: обновлена в ${updated} чатах из ${chats.length}`;
    // Отказы — не фон: пока их число не названо, «обновлено 2 из 45» и
    // «обновлено 45 из 45» в логе выглядят одинаково успешно.
    if (failed > 0) {
      this.logger.warn(
        `${summary}, не удалось в ${failed} (причины — в debug).`,
      );
      return;
    }
    this.logger.log(`${summary}.`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.bot) {
      await this.bot.stop();
    }
  }

  private parseIds(raw: string | undefined): Set<number> {
    const ids = (raw ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => Number(part))
      .filter((id) => Number.isInteger(id));
    return new Set(ids);
  }

  private parseUsernames(raw: string | undefined): Set<string> {
    const names = (raw ?? '')
      .split(',')
      .map((part) => part.trim().replace(/^@+/, '').toLowerCase())
      .filter((part) => part.length > 0);
    return new Set(names);
  }

  // Admin access: numeric id (TELEGRAM_ALLOWED_IDS) OR @username
  // (TELEGRAM_ALLOWED_USERNAMES), only in a private chat.
  private isPrivateWhitelisted(ctx: Context): boolean {
    if (ctx.chat?.type !== 'private') return false;
    const from = ctx.from;
    if (!from) return false;
    if (this.allowedUsers.has(from.id)) return true;
    const username = from.username?.toLowerCase();
    return username !== undefined && this.allowedUsernames.has(username);
  }

  private isAllowedGroup(ctx: Context): boolean {
    const type = ctx.chat?.type;
    return (
      (type === 'group' || type === 'supergroup') &&
      ctx.chat?.id !== undefined &&
      this.allowedGroups.has(ctx.chat.id)
    );
  }

  // Management commands: private chat + whitelisted user only.
  private async guardManagement(ctx: Context): Promise<boolean> {
    if (this.isPrivateWhitelisted(ctx)) return true;
    this.logger.warn(
      `Rejected management command from user ${String(ctx.from?.id)} in chat ${String(ctx.chat?.id)}`,
    );
    if (ctx.chat?.type === 'private') {
      await ctx.reply('⛔ Нет доступа.');
    } else {
      await ctx.reply('Эта команда доступна только в личных сообщениях бота.');
    }
    return false;
  }

  // /comments: whitelisted group (any member) or whitelisted user in private.
  private async guardComments(ctx: Context): Promise<boolean> {
    if (this.isAllowedGroup(ctx) || this.isPrivateWhitelisted(ctx)) return true;
    this.logger.warn(
      `Rejected /comments from user ${String(ctx.from?.id)} in chat ${String(ctx.chat?.id)}`,
    );
    await ctx.reply('⛔ Нет доступа.');
    return false;
  }

  // Рассылает напоминание о посте в ЛС всем зарегистрированным получателям,
  // затем отвечает админу сводкой (отправлено / не доставлено / не нажали старт).
  private async runNotify(
    _bot: Bot,
    ctx: Context,
    match: string,
  ): Promise<void> {
    const plan = await this.commands.buildPostNotification(match);
    if (plan.error) {
      await ctx.reply(plan.error);
      return;
    }

    const tail =
      plan.notRegistered.length > 0
        ? `\nНе нажали /start: ${plan.notRegistered.join(', ')}`
        : '';

    if (plan.recipients.length === 0) {
      await ctx.reply(
        `Некому отправлять: никто из активных аккаунтов не нажал /start.${tail}`,
      );
      return;
    }

    let sent = 0;
    const failed: string[] = [];
    for (const recipient of plan.recipients) {
      try {
        const result = await this.channels.sendReminders([
          {
            accountId: recipient.accountId,
            chatId: recipient.chatId,
            text: recipient.text,
          },
        ]);
        sent += result.sent;
        if (result.failed > 0) failed.push(`@${recipient.username}`);
      } catch (error) {
        failed.push(`@${recipient.username}`);
        this.logger.warn(
          `Failed to DM @${recipient.username} (${recipient.chatId})`,
          error,
        );
      }
    }

    const failedLine =
      failed.length > 0 ? `\n⚠️ Не доставлено: ${failed.join(', ')}` : '';
    await ctx.reply(
      `✅ Отправлено ${sent} из ${plan.recipients.length}.${failedLine}${tail}`,
    );
  }

  private registerCommands(bot: Bot): void {
    // /start открыт для всех в личке: сотрудники регистрируются, поделившись
    // номером (бот запоминает их chat id для рассылки), админам — список команд.
    bot.command('start', async (ctx) => {
      // Кнопка меню ставится каждому чату: дефолтная Telegram'ом не применяется.
      if (ctx.chat?.type === 'private') {
        void this.kpdFollowup
          .textsForTelegramUser(ctx.from?.id ?? 0)
          .then((texts) => this.setMenuButton(bot, ctx.chat?.id, texts));
      }
      if (ctx.chat?.type !== 'private') return;
      const from = ctx.from;
      this.logger.log(
        `/start from id=${String(from?.id)} username=@${from?.username ?? '-'}`,
      );
      // Deep-link handshake: `/start <token>` from the web-form registration link.
      // Takes precedence over the help / share-phone branches. We don't complete
      // here — we ask the applicant to share their phone, and finish the handshake
      // when the contact arrives (see the message:contact handler).
      const token = ctx.match?.trim();
      if (token && from) {
        // Сначала пробуем токен персональной ссылки: его выдают уже вошедшему
        // сотруднику, поэтому спрашивать в боте, кто он, незачем — привязываем
        // сразу. Токенов два вида, и различать их по виду нельзя (оба hex той
        // же длины), поэтому просто пробуем по очереди.
        const linked = await this.commands.linkByToken(
          token,
          from.id,
          from.username,
        );
        if (linked) {
          this.logger.log(`linked by token id=${from.id}`);
          await ctx.reply(linked.message, {
            reply_markup: { remove_keyboard: true },
          });
          return;
        }

        // Не персональная ссылка — значит заявка с сайта: там номер ещё и
        // становится контактом заявителя, поэтому его спрашиваем.
        this.pendingHandshake.set(from.id, token);
        const keyboard = new Keyboard()
          .requestContact('📱 Поделиться номером')
          .resized()
          .oneTime();
        await ctx.reply(this.commands.handshakePromptText(), {
          reply_markup: keyboard,
        });
        return;
      }
      if (this.isPrivateWhitelisted(ctx)) {
        await ctx.reply(this.commands.helpText());
        return;
      }
      const keyboard = new Keyboard()
        .requestContact('📱 Поделиться номером')
        .resized()
        .oneTime();
      await ctx.reply(this.commands.startPromptText(), {
        reply_markup: keyboard,
      });
    });
    // Получили контакт: подтверждаем им заявку с сайта или привязываем Telegram
    // по номеру; Instagram-логин спрашиваем, только если по номеру не вышло.
    bot.on('message:contact', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      const from = ctx.from;
      const contact = ctx.message.contact;
      // request_contact шлёт собственный номер отправителя; чужой отклоняем.
      if (!from || contact.user_id !== from.id) {
        await ctx.reply(
          'Пожалуйста, поделитесь своим собственным номером через кнопку.',
        );
        return;
      }
      // Web-form handshake awaiting a phone → complete it with the shared number.
      const handshakeToken = this.pendingHandshake.get(from.id);
      if (handshakeToken) {
        this.pendingHandshake.delete(from.id);
        const result = await this.commands.completeTelegramHandshake(
          handshakeToken,
          from.id,
          contact.phone_number,
        );
        this.logger.log(
          `handshake token=${handshakeToken} id=${from.id} ok=${result.ok}`,
        );
        await ctx.reply(result.message, {
          reply_markup: { remove_keyboard: true },
        });
        return;
      }
      await this.linkBySharedPhone(
        ctx,
        from.id,
        from.username,
        contact.phone_number,
      );
    });
    // Привязать/сменить Telegram. Доступна всем в личке, в отличие от /start:
    // тот для «своих» (whitelist) отвечает справкой и до привязки не доводит, а
    // полей для ручного ввода в интерфейсе больше нет — без /link у админов не
    // осталось бы способа задать Telegram вообще.
    bot.command('link', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      const keyboard = new Keyboard()
        .requestContact('📱 Поделиться номером')
        .resized()
        .oneTime();
      await ctx.reply(this.commands.linkPromptText(), {
        reply_markup: keyboard,
      });
    });
    // Смена пароля прямо из чата — для тех, кто пароль забыл. Латинское
    // написание регистрируется командой (попадает в меню бота), кириллическое
    // ловится текстом: Telegram считает командой только латиницу, поэтому
    // `/новый-пароль` до `bot.command` не доходит вовсе.
    bot.command('newpassword', (ctx) =>
      this.handlePasswordCommand(ctx, ctx.match),
    );
    bot.hears(CYRILLIC_PASSWORD_COMMAND, (ctx) =>
      this.handlePasswordCommand(ctx, ctx.match[1]),
    );

    bot.command('day', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      // Заодно обновляем кнопку: адрес Mini App мог измениться с прошлого раза.
      void this.kpdFollowup
        .textsForTelegramUser(ctx.from?.id ?? 0)
        .then((texts) => this.setMenuButton(bot, ctx.chat?.id, texts));
      const url = this.miniApp.link('/kpd/today');
      // Язык — из карточки того, кто пишет: подпись кнопки и приглашение должны
      // быть на нём же, что и сам Mini App.
      const texts = await this.kpdFollowup.textsForTelegramUser(
        ctx.from?.id ?? 0,
      );
      if (!url) {
        await ctx.reply(texts.BOT_DAY_PROMPT);
        return;
      }
      // Inline-кнопка, а не кнопка клавиатуры: Mini App, открытый с
      // клавиатуры, не получает `initData` (так устроен Telegram), и войти ему
      // нечем.
      await ctx.reply(texts.BOT_DAY_PROMPT, {
        reply_markup: new InlineKeyboard().webApp(texts.BOT_DAY_BUTTON, url),
      });
    });

    // Сразу на чаты — тот же Mini App, что и под кнопкой меню.
    bot.command('chat', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      const account = await this.accounts.findByTelegramChatId(
        String(ctx.chat.id),
      );
      const texts = chatTexts(account?.language);
      const url = this.miniApp.link('/chats');
      if (!url) {
        await ctx.reply(texts.CHAT_APP_UNAVAILABLE);
        return;
      }
      await ctx.reply(texts.CHAT_APP_PROMPT, {
        reply_markup: new InlineKeyboard().webApp(texts.CHAT_APP_BUTTON, url),
      });
    });

    bot.command('help', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(this.commands.helpText());
    });
    bot.command('notify', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await this.runNotify(bot, ctx, ctx.match);
    });
    bot.command('add', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleAdd(ctx.match));
    });
    bot.command('list', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleList());
    });
    bot.command('remove', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleRemove(ctx.match));
    });
    bot.command('check', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleCheck(ctx.match));
    });
    bot.command('comments', async (ctx) => {
      if (!(await this.guardComments(ctx))) return;
      await ctx.reply(await this.commands.handleComments(ctx.match));
    });
    // Регистрируется ПОСЛЕ команд: команды (текст со '/') перехватываются своими
    // обработчиками выше, а сюда доходит только обычный текст — шаг 2 регистрации
    // (Instagram-логин) от того, кто уже поделился номером.
    // Скриншот чека за сбор на дни рождения.
    //
    // Guard на приватный чат обязателен: бот сидит в группах, и без него любое
    // выложенное там фото попадало бы в приём чеков, а id группы не совпал бы
    // ни с одним аккаунтом — бот отвечал бы «неизвестный отправитель» в саму
    // группу на каждую картинку.
    bot.on('message:photo', (ctx) => this.handleReceiptPhoto(ctx));

    bot.on('message:text', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      const from = ctx.from;
      if (!from) return;
      const text = ctx.message.text;
      if (text.startsWith('/')) return;

      // Регистрация идёт первой: она ждёт конкретного ответа, и перехватывать его
      // нельзя.
      if (this.awaitingLogin.has(from.id)) {
        const result = await this.commands.completeRegistration(
          text,
          from.id,
          from.username,
        );
        if (result.ok) {
          this.awaitingLogin.delete(from.id);
        }
        await ctx.reply(result.message);
        return;
      }

      // Догоняющий отчёт за день, который закрылся автоматически. Проверяется
      // последним и только при наличии такой смены, поэтому обычные сообщения боту
      // по-прежнему остаются без ответа, как и раньше.
      const followup = await this.kpdFollowup.handleText(from.id, text);
      if (followup.handled && followup.reply) {
        await ctx.reply(followup.reply);
      }
    });
  }

  /**
   * Приём скриншота чека за сбор. Вынесен из регистрации хендлеров отдельным
   * методом, чтобы guard приватного чата можно было покрыть тестом: именно он
   * не даёт боту принять фото из рабочей группы за чек и ответить туда же.
   */
  /**
   * Привязка по номеру из «поделиться контактом» — без вопроса про Instagram.
   *
   * Номер однозначно указывает на сотрудника — по нему же человек входит в
   * систему. Спрашивать сверх этого Instagram-логин незачем: его надо вспомнить
   * и написать без опечатки, а при промахе бот отвечал «логин не найден», и
   * привязка не доходила до конца. Если по номеру не вышло (номера нет или он
   * записан у нескольких действующих), бот ждёт Instagram-логин, а ответ
   * объясняет, почему не вышло по номеру.
   */
  async linkBySharedPhone(
    ctx: Context,
    userId: number,
    telegramUsername: string | undefined,
    phone: string,
  ): Promise<void> {
    const byPhone = await this.commands.linkByPhone(
      phone,
      userId,
      telegramUsername,
    );
    if (byPhone.linked) {
      this.logger.log(`linked by phone id=${userId} phone=${phone}`);
    } else {
      this.awaitingLogin.add(userId);
      this.logger.log(
        `contact from id=${userId} username=@${telegramUsername ?? '-'} phone=${phone} — awaiting login`,
      );
    }
    await ctx.reply(byPhone.message, {
      reply_markup: { remove_keyboard: true },
    });
  }

  /**
   * Смена пароля из личного чата: `/newpassword <пароль>`.
   *
   * Старый пароль не спрашивается — команда для тех, кто его забыл. Личность
   * подтверждает сам канал: `telegramChatId` проставляется только при привязке
   * через бота, значит написать может лишь владелец этого Telegram-аккаунта.
   *
   * Присланное сообщение удаляется сразу после смены. Иначе пароль остался бы
   * в переписке навсегда — на всех устройствах человека и в облаке Telegram, —
   * и любой, кто получит доступ к разблокированному телефону, прочитал бы его.
   * Bot API разрешает боту удалять входящие сообщения в личных чатах, и это
   * единственное, что делает такую команду приемлемой.
   */
  async handlePasswordCommand(
    ctx: Context,
    rawPassword: string | undefined,
  ): Promise<void> {
    if (ctx.chat?.type !== 'private') {
      await ctx.reply(PASSWORD_IN_GROUP);
      return;
    }

    const parsed = parseNewPassword(rawPassword);
    if (!parsed.ok) {
      // Подсказку шлём, но сообщение всё равно убираем: в нём мог быть пароль,
      // просто слишком короткий — он от этого не перестаёт быть паролем.
      await this.deleteIncoming(ctx);
      await ctx.reply(parsed.reply);
      return;
    }

    const chatId = String(ctx.chat.id);
    if (!this.passwordAttempts.allow(chatId)) {
      await this.deleteIncoming(ctx);
      await ctx.reply(PASSWORD_TOO_OFTEN);
      return;
    }

    // Сообщение убирается ДО обращения к базе: хэширование пароля намеренно
    // небыстрое, и всё это время пароль висел бы в чате.
    const deleted = await this.deleteIncoming(ctx);

    const result = await this.users.changePasswordFromTelegram(
      chatId,
      parsed.password,
    );
    if (result.outcome === 'account-not-found') {
      await ctx.reply(PASSWORD_NO_ACCOUNT);
      return;
    }
    if (result.outcome === 'no-login') {
      await ctx.reply(PASSWORD_NO_LOGIN);
      return;
    }

    this.logger.log(`Password changed from Telegram for login ${result.login}`);
    await ctx.reply(deleted ? PASSWORD_CHANGED : PASSWORD_CHANGED_BUT_KEPT);
  }

  /**
   * Убирает присланное сообщение из чата. Возвращает, получилось ли.
   *
   * Провал не прерывает смену пароля, но и не замалчивается: человеку отвечают
   * другим текстом — с просьбой удалить сообщение вручную. Молча оставить пароль
   * в переписке хуже, чем признать промах.
   */
  private async deleteIncoming(ctx: Context): Promise<boolean> {
    try {
      await ctx.deleteMessage();
      return true;
    } catch (error) {
      this.logger.warn(
        `Не удалось удалить сообщение с паролем в чате ${String(ctx.chat?.id)}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  async handleReceiptPhoto(ctx: Context): Promise<void> {
    if (ctx.chat?.type !== 'private') return;

    const photo = await this.downloadPhoto(ctx);
    if (!photo) {
      await ctx.reply(
        'Не удалось скачать изображение. Попробуйте отправить его ещё раз.',
      );
      return;
    }

    const outcome = await this.fundReceipts.record(
      String(ctx.chat.id),
      photo.buffer,
      photo.mime,
      new Date(),
    );

    await ctx.reply(receiptReplyText(outcome));
  }

  // Берём самый крупный вариант из photo[] — в мелкие чек не вчитаться.
  // getFile не сохраняет имя и MIME, поэтому MIME выводим из расширения пути.
  private async downloadPhoto(
    ctx: Context,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    try {
      const file = await ctx.getFile();
      if (!file.file_path) return null;

      const response = await fetch(
        `https://api.telegram.org/file/bot${this.botToken}/${file.file_path}`,
      );
      if (!response.ok) {
        this.logger.warn(`Photo download failed: HTTP ${response.status}`);
        return null;
      }

      return {
        buffer: Buffer.from(await response.arrayBuffer()),
        mime: mimeFromPath(file.file_path),
      };
    } catch (error) {
      // Файл больше 20 МБ, протухшая ссылка, сетевой сбой — во всех случаях
      // пользователю отвечаем понятным текстом, а не молчим.
      this.logger.warn('Failed to fetch a photo from Telegram', error);
      return null;
    }
  }
}

function mimeFromPath(filePath: string): string {
  const extension = filePath.split('.').pop()?.toLowerCase();
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function receiptReplyText(outcome: ReceiptOutcome): string {
  switch (outcome.status) {
    case 'recorded':
      return `✅ Чек принят и записан за ${outcome.period}. Спасибо!`;
    case 'unknown-sender':
      return (
        'Не удалось определить, кто вы. Чек не записан.\n' +
        'Напишите администратору — нужно связать ваш Telegram с профилем сотрудника.'
      );
    case 'fund-not-configured':
      return (
        'Сбор ещё не настроен, поэтому чек не записан. ' +
        'Сообщите администратору.'
      );
  }
}
