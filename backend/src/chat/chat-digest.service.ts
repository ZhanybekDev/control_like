import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { cabinetNumberOfChatLink } from '../cabinets/chat-link';
import { chatTexts } from '../common/i18n/chat-texts';
import {
  NotificationsService,
  type DigestRow,
} from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import {
  TELEGRAM_SENDER,
  type TelegramReminderRecipient,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { ChatDirectoryService } from './chat-directory.service';
import { ChatConfig } from './chat.config';

/**
 * Telegram-дайджест: непрочитанное тех, кого не было в сети дольше
 * `CHAT_TG_DIGEST_DELAY_MIN`. Одно сообщение на человека — все его треды и
 * задачи списком, а не по сообщению на каждую строку колокольчика.
 *
 * Сроки лежат в строках уведомлений, а не в таймерах процесса, поэтому
 * рестарт дайджест не теряет: следующий проход подберёт всё, чему пора.
 */
@Injectable()
export class ChatDigestService {
  private readonly logger = new Logger(ChatDigestService.name);

  constructor(
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    private readonly directory: ChatDirectoryService,
    private readonly config: ChatConfig,
    @Inject(TELEGRAM_SENDER) private readonly telegram: TelegramSender,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async send(): Promise<void> {
    try {
      await this.sendDue();
    } catch (error) {
      this.logger.error(
        'Telegram-дайджест не разослан',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async sendDue(): Promise<void> {
    const rows = await this.notifications.takeDueDigests(
      this.realtime.presence.onlineUserIds(),
    );
    if (rows.length === 0) return;

    const byUser = new Map<number, DigestRow[]>();
    for (const row of rows) {
      byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    }

    const recipients: TelegramReminderRecipient[] = [];
    for (const [userId, own] of byUser) {
      const person = await this.directory.person(userId);
      if (!person || person.telegramChatId === null) {
        this.logger.warn(
          `Дайджест пользователю ${userId} не отправлен: нет чата с ботом`,
        );
        continue;
      }
      recipients.push(
        this.digestFor(person.telegramChatId, person.language, own),
      );
    }
    if (recipients.length === 0) return;
    if (!this.telegram.isConfigured()) {
      this.logger.warn(
        `Бот не настроен — дайджест ${recipients.length} сотрудникам не отправлен`,
      );
      return;
    }
    const result = await this.telegram.sendReminders(recipients);
    if (result.failed > 0) {
      this.logger.warn(
        `Дайджест: Telegram не принял ${result.failed} из ${recipients.length}`,
      );
    }
  }

  private digestFor(
    chatId: string,
    language: string,
    rows: DigestRow[],
  ): TelegramReminderRecipient {
    const texts = chatTexts(language);
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const lines = [...rows]
      .sort((a, b) => b.id - a.id)
      .map(
        (row) =>
          `${row.title}${row.count > 1 ? ` (${row.count})` : ''}\n${row.body}`,
      );
    // «Открыть» ведёт к самому свежему: с него человек и начнёт.
    const newest = rows.reduce((a, b) => (b.id > a.id ? b : a));
    const button = this.config.telegramButton(texts.OPEN_BUTTON, {
      sitePath: newest.link,
      peerCabinetNumber: cabinetNumberOfChatLink(newest.link),
    });
    return {
      chatId,
      text: [texts.digestTitle(total), ...lines].join('\n\n'),
      ...(button ? { button } : {}),
    };
  }
}
