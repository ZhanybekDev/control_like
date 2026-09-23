import { Inject, Injectable, Logger } from '@nestjs/common';
import { kpdTexts } from '../common/i18n/kpd-texts';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';

/**
 * Расписка в чат о КПД, написанном в Mini App.
 *
 * Экран подтверждения живёт секунду и уходит вместе с приложением, а сообщение
 * в переписке остаётся: человек видит его и вечером, и на следующий день. Тем же
 * ответом бот встречает КПД, присланный сообщением, — путей два, ответ один.
 *
 * С сайта расписка не уходит: там подтверждение никуда не исчезает.
 */
@Injectable()
export class KpdReceiptService {
  private readonly logger = new Logger(KpdReceiptService.name);

  constructor(
    @Inject(TELEGRAM_SENDER) private readonly sender: TelegramSender,
  ) {}

  /**
   * Подтвердить запись в чате сотрудника.
   *
   * Ошибку не возвращает и не бросает: КПД к этому моменту уже в базе, и
   * уронить ответ приложению из-за недоступного бота значило бы показать
   * человеку «не сохранилось» над сохранённым отчётом. Каждая причина, по
   * которой расписки не будет, пишется в лог — молча не теряется ни одна.
   */
  async confirm(
    account: {
      id: number;
      telegramChatId: string | null;
      language: string | null;
    },
    options: { updated: boolean },
  ): Promise<void> {
    try {
      const chatId = account.telegramChatId;
      if (chatId === null) {
        // Mini App находит сотрудника по telegram-id, поэтому чат у него есть.
        // Но колонка допускает NULL, и отправка в него выглядела бы как
        // доставленное сообщение.
        this.logger.warn(
          `КПД сохранён, расписка не отправлена: у сотрудника ${account.id} нет привязанного чата`,
        );
        return;
      }
      if (!this.sender.isConfigured()) {
        // Локально токен пустой намеренно (им поллит прод) — это не ошибка, но и
        // не повод считать, что сообщение ушло.
        this.logger.warn(
          'КПД сохранён, расписка не отправлена: бот не настроен',
        );
        return;
      }

      const texts = kpdTexts(account.language);
      const result = await this.sender.sendReminders([
        {
          chatId,
          text: options.updated
            ? texts.BOT_REPORT_UPDATED
            : texts.BOT_REPORT_SAVED,
        },
      ]);
      if (result.failed > 0) {
        this.logger.warn(
          `КПД сохранён, расписка не доставлена сотруднику ${account.id}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `КПД сохранён, отправка расписки сотруднику ${account.id} сорвалась`,
        error,
      );
    }
  }
}
