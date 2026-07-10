import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot, type Context } from 'grammy';
import { TelegramCommandsService } from './telegram-commands.service';

@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private bot?: Bot;
  private allowedUsers = new Set<number>();
  private allowedGroups = new Set<number>();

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
    this.allowedGroups = this.parseIds(
      this.config.get<string>('TELEGRAM_ALLOWED_GROUP_IDS'),
    );
    if (this.allowedUsers.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_IDS is empty — management commands will reject every user.',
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

  private isPrivateWhitelisted(ctx: Context): boolean {
    return (
      ctx.chat?.type === 'private' &&
      ctx.from?.id !== undefined &&
      this.allowedUsers.has(ctx.from.id)
    );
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

  private registerCommands(bot: Bot): void {
    bot.command(['start', 'help'], async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(this.commands.helpText());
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
  }
}
