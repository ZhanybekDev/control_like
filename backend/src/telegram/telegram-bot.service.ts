import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot, type Context, Keyboard } from 'grammy';
import { TelegramCommandsService } from './telegram-commands.service';

// Пауза между отправками рассылки — держим ниже лимита Telegram (~30 msg/s
// на разных получателей), чтобы не ловить 429.
const NOTIFY_DELAY_MS = 50;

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

  constructor(
    private readonly config: ConfigService,
    private readonly commands: TelegramCommandsService,
  ) {}

  onModuleInit(): void {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.',
      );
      return;
    }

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
    bot: Bot,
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
        await bot.api.sendMessage(recipient.chatId, recipient.text);
        sent += 1;
      } catch (error) {
        failed.push(`@${recipient.username}`);
        this.logger.warn(
          `Failed to DM @${recipient.username} (${recipient.chatId})`,
          error,
        );
      }
      await sleep(NOTIFY_DELAY_MS);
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
    // Шаг 1 → шаг 2: получили контакт (номер) — просим Instagram-логин.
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
      this.awaitingLogin.add(from.id);
      this.logger.log(
        `contact from id=${from.id} username=@${from.username ?? '-'} phone=${contact.phone_number} — awaiting login`,
      );
      await ctx.reply(this.commands.loginPromptText(), {
        reply_markup: { remove_keyboard: true },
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
    bot.on('message:text', async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      const from = ctx.from;
      if (!from || !this.awaitingLogin.has(from.id)) return;
      const text = ctx.message.text;
      if (text.startsWith('/')) return;
      const result = await this.commands.completeRegistration(
        text,
        from.id,
        from.username,
      );
      if (result.ok) {
        this.awaitingLogin.delete(from.id);
      }
      await ctx.reply(result.message);
    });
  }
}
