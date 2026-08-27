// Все тексты рассылки о контрактах — в одном месте: они пишутся живым людям, и
// править их удобнее подряд, а не выискивая строки по сервису.

function pluralDays(count: number): string {
  const abs = Math.abs(count);
  const lastTwo = abs % 100;
  const last = abs % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return 'дней';
  if (last === 1) return 'день';
  if (last >= 2 && last <= 4) return 'дня';
  return 'дней';
}

/** «17.08.2026» — как человек читает дату, а не как её хранит база. */
export function displayDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

export function daysPhrase(days: number): string {
  return `${days} ${pluralDays(days)}`;
}

/**
 * Адресное предупреждение кадровику по конкретному человеку.
 *
 * Отдельно от сводки намеренно: сводка отвечает на вопрос «что на горизонте»,
 * а это — «по этому человеку пора действовать». Одной строкой в общем списке
 * такое сообщение теряется ровно тогда, когда список длинный.
 */
export function contractAlertValues(
  daysLeft: number,
  person: {
    fullName: string;
    district: string | null;
    position: string | null;
  },
  endDate: string,
): Record<string, string> {
  // Район и должность заполнены не у всех: пустая скобка читалась бы как
  // ошибка, поэтому строка собирается из того, что есть.
  const details = [person.district, person.position].filter(Boolean).join(', ');

  return {
    срок: daysPhrase(daysLeft),
    сотрудник: `${person.fullName}${details ? ` (${details})` : ''}`,
    дата: displayDate(endDate),
  };
}

export interface DigestLine {
  fullName: string;
  district: string | null;
  endDate: string;
  daysLeft: number;
}

// Район печатается только когда он заполнен: у перенесённых из кадрового списка
// строк его нет, и «Иванов () — истёк …» читалось бы как ошибка.
const withDistrict = (line: DigestLine): string =>
  line.district ? `${line.fullName} (${line.district})` : line.fullName;

/**
 * Сколько строк показывать в одном блоке сводки.
 *
 * Предел сообщения Telegram — 4096 символов, строка сводки — около семидесяти.
 * Без ограничения растущий штат однажды переваливает за предел, и сообщение не
 * уходит **целиком** — вместе с блоком просроченных, ради которого всё и
 * затевалось. Отказ при этом тихий: отправитель посчитает его в `failed`, а
 * кадровик просто не получит ничего.
 */
const MAX_DIGEST_LINES = 15;

/**
 * Строки блока с хвостом о скрытых.
 *
 * Обрезка обязана называть себя: «показаны 15 из 40» — это разная работа для
 * кадровика по сравнению с «их пятнадцать», а молчаливое усечение читается как
 * полный список.
 */
function digestRows(
  lines: DigestLine[],
  format: (line: DigestLine) => string,
): string {
  const shown = lines.slice(0, MAX_DIGEST_LINES).map(format);
  const hidden = lines.length - shown.length;
  if (hidden > 0) {
    shown.push(`…и ещё ${hidden} — весь список в разделе «Контракты»`);
  }
  return shown.join('\n');
}

/**
 * Сводка кадровику.
 *
 * Просроченные идут первым блоком и повторяются каждый день, пока контракт не
 * закроют: одно уведомление в день окончания теряется ровно так же, как теряется
 * человеческая память, — а именно из-за этого сотрудник и продолжает получать
 * зарплату по истёкшему договору.
 */
/** Первая строка сводки. Отдельно, потому что её администратор правит из интерфейса. */
export const DIGEST_HEADER = '📋 Контракты сотрудников';

export function hrDigest(
  expired: DigestLine[],
  expiring: DigestLine[],
  header: string = DIGEST_HEADER,
): string {
  const blocks: string[] = [header];

  if (expired.length > 0) {
    const rows = digestRows(
      expired,
      (line) =>
        `• ${withDistrict(line)} — истёк ${displayDate(line.endDate)}, ` +
        `просрочка ${daysPhrase(Math.abs(line.daysLeft))}`,
    );
    blocks.push(`❗️ ПРОСРОЧЕНЫ — требуется решение:\n${rows}`);
  }

  if (expiring.length > 0) {
    const rows = digestRows(
      expiring,
      (line) =>
        `• ${withDistrict(line)} — до ${displayDate(line.endDate)}, ` +
        `осталось ${daysPhrase(line.daysLeft)}`,
    );
    blocks.push(`⏳ Скоро заканчиваются:\n${rows}`);
  }

  return blocks.join('\n\n');
}
