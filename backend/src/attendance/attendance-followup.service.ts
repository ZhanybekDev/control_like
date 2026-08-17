import { Injectable, Logger } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import * as texts from './attendance.texts';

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
    return { handled: true, reply: texts.BOT_REPORT_SAVED };
  }
}
