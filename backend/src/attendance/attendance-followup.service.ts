import { Injectable, Logger } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import {
  attendanceTexts,
  type AttendanceTexts,
} from '../common/i18n/attendance-texts';

/**
 * Догоняющий отчёт: сотрудник отвечает текстом на утренний вопрос про день, который
 * закрылся автоматически.
 *
 * Состояние ищется в базе, а не хранится в памяти процесса: перезапуск backend не
 * должен терять ожидание ответа.
 *
 * Вызывается из обработчика текста в боте **последним** — после сценария регистрации.
 * Метод сам отвечает `handled: false`, если дописывать некуда, чтобы бот не отвечал
 * на каждое случайное сообщение.
 */
@Injectable()
export class AttendanceFollowupService {
  private readonly logger = new Logger(AttendanceFollowupService.name);

  constructor(private readonly attendance: AttendanceService) {}

  /**
   * Набор текстов для того, кто пишет боту.
   *
   * Бот знает только telegram-id: язык лежит в карточке сотрудника, и достать
   * его может тот, кто умеет карточку найти. Незнакомый чат — русский: писать
   * незнакомцу на языке, который он не выбирал, не на чем.
   */
  async textsForTelegramUser(telegramUserId: number): Promise<AttendanceTexts> {
    const account =
      await this.attendance.findAccountByTelegramId(telegramUserId);
    return attendanceTexts(account?.language);
  }

  async handleText(
    telegramUserId: number,
    text: string,
  ): Promise<{ handled: boolean; reply?: string }> {
    const report = text.trim();
    if (report === '') return { handled: false };

    const account =
      await this.attendance.findAccountByTelegramId(telegramUserId);
    if (account === null) return { handled: false };

    const shift = await this.attendance.findShiftAwaitingReport(account.id);
    if (shift === null) return { handled: false };

    const saved = await this.attendance.appendReport(shift.id, report);
    if (saved === null) {
      // Между выборкой и записью отчёт уже появился — второе сообщение подряд.
      return { handled: false };
    }

    this.logger.log(`Догоняющий отчёт дописан в смену ${shift.id}`);
    // Ответ — на языке сотрудника: он и спрашивал у бота на нём же.
    return {
      handled: true,
      reply: attendanceTexts(account.language).BOT_REPORT_SAVED,
    };
  }
}
