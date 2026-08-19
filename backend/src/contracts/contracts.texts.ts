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
 * Сообщение сотруднику о его собственном сроке.
 *
 * Разные остатки — разные слова: «остался 1 день» и «истекает через 30 дней»
 * требуют разной срочности, а один шаблон на все случаи читался бы как спам.
 *
 * Считает по **фактическому остатку**, а не по порогу напоминания. Порог — это
 * учёт «что уже отправляли», и с остатком он совпадает лишь пока крон
 * отрабатывает каждый день. Ровно ради пропущенных дней догоняющий механизм и
 * заведён: после суток простоя остаток в 5 дней подберёт порог 7, и человек
 * прочёл бы «осталось 7 дней», имея пять. Сообщение о сроке, называющее не тот
 * срок, хуже отсутствия сообщения — по нему планируют.
 */
export function employeeReminder(daysLeft: number, endDate: string): string {
  const end = displayDate(endDate);

  if (daysLeft < 0) {
    return (
      `❗️ Срок вашего контракта истёк ${end}.\n\n` +
      'Обратитесь в отдел кадров — работать по истёкшему контракту нельзя.'
    );
  }

  if (daysLeft === 0) {
    return (
      `❗️ Сегодня последний день вашего контракта (до ${end}).\n\n` +
      'Если продление не оформлено — обратитесь в отдел кадров сегодня.'
    );
  }

  return (
    `⏳ Ваш контракт заканчивается ${end} — осталось ${daysPhrase(daysLeft)}.\n\n` +
    'Если планируете продолжать работу, заранее решите вопрос продления в отделе кадров.'
  );
}

/**
 * Адресное предупреждение кадровику по конкретному человеку.
 *
 * Отдельно от сводки намеренно: сводка отвечает на вопрос «что на горизонте»,
 * а это — «по этому человеку пора действовать». Одной строкой в общем списке
 * такое сообщение теряется ровно тогда, когда список длинный.
 */
export function hrContractAlert(
  daysLeft: number,
  employee: {
    fullName: string | null;
    pssiName: string;
    position: string | null;
  },
  endDate: string,
): string {
  const who = employee.fullName ?? 'Сотрудник';
  const position = employee.position ? `, ${employee.position}` : '';

  return (
    `⚠️ Через ${daysPhrase(daysLeft)} заканчивается контракт.\n\n` +
    `${who} (${employee.pssiName}${position})\n` +
    `Срок до ${displayDate(endDate)}.\n\n` +
    'Нужно продлить или оформить расторжение — раздел «Контракты».'
  );
}

export interface DigestLine {
  fullName: string;
  pssiName: string;
  endDate: string;
  daysLeft: number;
}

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
export function hrDigest(
  expired: DigestLine[],
  expiring: DigestLine[],
): string {
  const blocks: string[] = ['📋 Контракты сотрудников'];

  if (expired.length > 0) {
    const rows = digestRows(
      expired,
      (line) =>
        `• ${line.fullName} (${line.pssiName}) — истёк ${displayDate(line.endDate)}, ` +
        `просрочка ${daysPhrase(Math.abs(line.daysLeft))}`,
    );
    blocks.push(`❗️ ПРОСРОЧЕНЫ — требуется решение:\n${rows}`);
  }

  if (expiring.length > 0) {
    const rows = digestRows(
      expiring,
      (line) =>
        `• ${line.fullName} (${line.pssiName}) — до ${displayDate(line.endDate)}, ` +
        `осталось ${daysPhrase(line.daysLeft)}`,
    );
    blocks.push(`⏳ Скоро заканчиваются:\n${rows}`);
  }

  return blocks.join('\n\n');
}
