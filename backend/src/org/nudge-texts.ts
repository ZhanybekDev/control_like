import { DEFAULT_LANGUAGE, type Language } from '../common/language.constants';

/**
 * Текст оповещения на языке получателя.
 *
 * Устроен как `common/i18n/kpd-texts.ts`: русский — исходный текст, кыргызский
 * его зеркалит, тест следит, чтобы наборы не разошлись. Бот говорит с человеком
 * на его языке (`account.language`), и сообщение, ради которого он оторвётся от
 * дел, — не то место, где стоит переходить на второй язык.
 *
 * Месяц в тексте не назван намеренно: оповещение всегда про текущий, а имя
 * месяца потребовало бы своей таблицы склонений на двух языках ради одной
 * строки.
 */
export interface NudgeText {
  (input: {
    recipientName: string;
    senderName: string;
    done: number;
    total: number;
  }): string;
}

const ru: NudgeText = ({ recipientName, senderName, done, total }) =>
  `Здравствуйте, ${recipientName}.\n\n` +
  `${senderName} просит обратить внимание на задачи вашего направления: ` +
  `за этот месяц принято ${done} из ${total}.\n\n` +
  `Посмотреть, за кем что числится, можно в разделе «Задания».`;

const ky: NudgeText = ({ recipientName, senderName, done, total }) =>
  `Саламатсызбы, ${recipientName}.\n\n` +
  `${senderName} багытыңыздагы тапшырмаларга көңүл бурууну өтүнөт: ` +
  `бул айда ${total} тапшырманын ${done} кабыл алынды.\n\n` +
  `Кимде эмне турганын «Тапшырмалар» бөлүмүнөн көрө аласыз.`;

const CATALOGS: Record<Language, NudgeText> = { ru, ky };

export function nudgeText(language: string | null | undefined): NudgeText {
  return (
    CATALOGS[(language as Language) ?? DEFAULT_LANGUAGE] ??
    CATALOGS[DEFAULT_LANGUAGE]
  );
}
