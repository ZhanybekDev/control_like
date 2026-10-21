import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  TELEGRAM_SENDER,
  type TelegramButton,
  type TelegramPhotoRecipient,
  type TelegramReminderResult,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { WebPushService, type DeliveryPerson } from './web-push.service';
import { NotificationsService } from './notifications.service';

export interface ChannelRecipient {
  userId?: number;
  accountId?: number;
  chatId: string | null;
  text: string;
  button?: TelegramButton;
  title?: string;
  link?: string;
  tag?: string;
  photo?: Omit<TelegramPhotoRecipient, 'chatId'>;
}

@Injectable()
export class NotificationChannelService {
  private readonly logger = new Logger(NotificationChannelService.name);

  constructor(
    @Inject(TELEGRAM_SENDER) private readonly telegram: TelegramSender,
    private readonly webPush: WebPushService,
    private readonly notifications: NotificationsService,
  ) {}

  isConfigured(): boolean {
    return this.telegram.isConfigured() || this.webPush.publicKey !== null;
  }

  canReach(person: { chatId: string | null; pushEnabled?: boolean }): boolean {
    return (
      (this.telegram.isConfigured() && person.chatId !== null) ||
      (this.webPush.publicKey !== null && person.pushEnabled === true)
    );
  }

  async reachableAccountIds(accountIds: number[]): Promise<Set<number>> {
    const people = await this.webPush.people([], accountIds);
    return new Set(
      people
        .filter((person) => person.accountId !== null && this.canReach(person))
        .map((person) => person.accountId!),
    );
  }

  async sendReminders(
    recipients: ChannelRecipient[],
  ): Promise<TelegramReminderResult> {
    if (recipients.length === 0) return { sent: 0, failed: 0 };
    const people = await this.webPush.people(
      recipients.flatMap((recipient) =>
        recipient.userId === undefined ? [] : [recipient.userId],
      ),
      recipients.flatMap((recipient) =>
        recipient.accountId === undefined ? [] : [recipient.accountId],
      ),
      recipients.flatMap((recipient) =>
        recipient.chatId === null ? [] : [recipient.chatId],
      ),
    );
    let sent = 0;
    let failed = 0;
    for (const recipient of recipients) {
      const person = this.personFor(recipient, people);
      if (!person) {
        this.logger.warn(
          'Получатель уведомления не имеет действующего аккаунта',
        );
        continue;
      }
      let rejected = false;
      if (person.chatId !== null && this.telegram.isConfigured()) {
        const textResult = await this.telegram.sendReminders(
          [
            {
              chatId: person.chatId,
              text: recipient.text,
              ...(recipient.button ? { button: recipient.button } : {}),
            },
          ],
          true,
        );
        const photoResult = recipient.photo
          ? await this.telegram.sendPhotos(
              [{ chatId: person.chatId, ...recipient.photo }],
              true,
            )
          : { sent: 0, failed: 0 };
        if (textResult.sent + photoResult.sent > 0) {
          sent += textResult.sent + photoResult.sent;
          failed += textResult.failed + photoResult.failed;
          continue;
        }
        const failures = [
          ...(textResult.failures ?? []),
          ...(photoResult.failures ?? []),
        ];
        rejected =
          failures.length === textResult.failed + photoResult.failed &&
          failures.length > 0 &&
          failures.every((failure) => failure.definite);
        if (!rejected) {
          this.logger.warn(
            `Telegram: результат доставки пользователю ${person.userId} не подтверждён; резервный канал не запущен`,
          );
          failed++;
          continue;
        }
      }
      if (
        person.userId === null ||
        !person.pushEnabled ||
        this.webPush.publicKey === null
      ) {
        this.logger.warn(
          `Пользователю ${person.userId} недоступны каналы уведомлений`,
        );
        if (rejected) failed++;
        continue;
      }
      try {
        const title = recipient.title ?? 'ССИ';
        const link =
          recipient.text.length > 400
            ? await this.notifications.storeExternalMessage(person.userId, {
                title,
                body: recipient.text,
                link: recipient.link ?? '/',
              })
            : (recipient.link ?? '/');
        const delivered = await this.webPush.send(
          person.userId,
          {
            title,
            body: recipient.text,
            link,
            tag: recipient.tag ?? `notification-${randomUUID()}`,
          },
          true,
        );
        if (delivered > 0) sent++;
        else failed++;
      } catch (error) {
        failed++;
        this.logger.error(
          `Push пользователю ${person.userId} не отправлен; остальные получатели продолжают обрабатываться`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return { sent, failed };
  }

  private personFor(
    recipient: ChannelRecipient,
    people: DeliveryPerson[],
  ): DeliveryPerson | undefined {
    if (recipient.userId !== undefined)
      return people.find((person) => person.userId === recipient.userId);
    if (recipient.accountId !== undefined)
      return people.find((person) => person.accountId === recipient.accountId);
    return people.find(
      (person) => person.chatId !== null && person.chatId === recipient.chatId,
    );
  }
}
