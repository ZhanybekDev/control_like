import { Injectable, Logger } from '@nestjs/common';
import { KpdService } from './kpd.service';
import { kpdTexts, type KpdTexts } from '../common/i18n/kpd-texts';
import { workDateOf } from './work-date';
import { isBailiff } from '../video-reports/bailiff';

/**
 * КПД, присланный сообщением боту.
 *
 * Самый короткий путь для сотрудника: вечернее напоминание приходит в чат, и
 * ответ на него — уже готовый отчёт, без открывания приложения.
 *
 * Вызывается из обработчика текста в боте **последним** — после сценария
 * регистрации. Метод сам отвечает `handled: false`, когда сообщение не для
 * него, чтобы бот не отвечал на каждое случайное слово.
 */
@Injectable()
export class KpdFollowupService {
  private readonly logger = new Logger(KpdFollowupService.name);

  constructor(private readonly kpd: KpdService) {}

  /**
   * Набор текстов для того, кто пишет боту.
   *
   * Бот знает только telegram-id: язык лежит в карточке сотрудника, и достать
   * его может тот, кто умеет карточку найти. Незнакомый чат — русский: писать
   * незнакомцу на языке, который он не выбирал, не на чем.
   */
  async textsForTelegramUser(telegramUserId: number): Promise<KpdTexts> {
    const account = await this.kpd.findAccountByTelegramId(telegramUserId);
    return kpdTexts(account?.language);
  }

  /**
   * Все привязанные чаты с подписью кнопки на языке владельца чата.
   *
   * Отдаётся сразу с текстами, а не сырыми карточками: язык — деталь карточки
   * сотрудника, и боту, который просто расставляет кнопки, знать про неё
   * незачем.
   */
  async chatsForMenuButton(): Promise<{ chatId: number; texts: KpdTexts }[]> {
    const chats = await this.kpd.linkedTelegramChats();
    return chats
      .map((chat) => ({
        chatId: Number(chat.chatId),
        texts: kpdTexts(chat.language),
      }))
      .filter((chat) => Number.isSafeInteger(chat.chatId) && chat.chatId !== 0);
  }

  async handleText(
    telegramUserId: number,
    text: string,
  ): Promise<{ handled: boolean; reply?: string }> {
    const report = text.trim();
    if (report === '') return { handled: false };

    const account = await this.kpd.findAccountByTelegramId(telegramUserId);
    if (account === null) return { handled: false };

    const texts = kpdTexts(account.language);
    // Раньше проверки «уже записан»: судисполнителю с текстовым КПД за сегодня
    // ответ «уже записан» подсказал бы, что текст здесь вообще принимается.
    if (isBailiff(account)) {
      return { handled: true, reply: texts.BOT_VIDEO_ONLY };
    }
    const today = workDateOf(new Date());

    // Написанный КПД сообщением не переписывается: человек мог прислать вдогонку
    // уточнение в одно слово, и затереть им отчёт на полстраницы — потеря, о
    // которой он узнает не скоро. Правка есть в приложении, там видно, что
    // заменяешь.
    const existing = await this.kpd.findReport(account.id, today);
    if (existing !== null) {
      return { handled: true, reply: texts.BOT_ALREADY_REPORTED };
    }

    await this.kpd.saveReport({ account, day: today, report });

    this.logger.log(`КПД за ${today} принят сообщением от ${account.id}`);
    // Ответ — на языке сотрудника: он и получал напоминание на нём же.
    return { handled: true, reply: texts.BOT_REPORT_SAVED };
  }
}
