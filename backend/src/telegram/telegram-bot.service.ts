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

    const allowed = this.parseAllowedIds(
      this.config.get<string>('TELEGRAM_ALLOWED_IDS'),
    );
    if (allowed.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_IDS is empty — the bot will reject every user.',
      );
    }

    const bot = new Bot(token);
    this.registerAuth(bot, allowed);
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

  private parseAllowedIds(raw: string | undefined): Set<number> {
    const ids = (raw ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => Number(part))
      .filter((id) => Number.isInteger(id));
    return new Set(ids);
  }

  private registerAuth(bot: Bot, allowed: Set<number>): void {
    bot.use(async (ctx: Context, next) => {
      const userId = ctx.from?.id;
      if (userId === undefined || !allowed.has(userId)) {
        this.logger.warn(`Rejected update from user ${String(userId)}`);
        if (ctx.chat) {
          await ctx.reply('⛔ Нет доступа.');
        }
        return;
      }
      await next();
    });
  }

  private registerCommands(bot: Bot): void {
    bot.command(['start', 'help'], (ctx) =>
      ctx.reply(this.commands.helpText()),
    );
    bot.command('add', async (ctx) =>
      ctx.reply(await this.commands.handleAdd(ctx.match)),
    );
    bot.command('list', async (ctx) =>
      ctx.reply(await this.commands.handleList()),
    );
    bot.command('remove', async (ctx) =>
      ctx.reply(await this.commands.handleRemove(ctx.match)),
    );
    bot.command('check', async (ctx) =>
      ctx.reply(await this.commands.handleCheck(ctx.match)),
    );
  }
}
