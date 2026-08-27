// Тексты, которые видит сотрудник. Активные глаголы, никаких извинений и кодов
// ошибок: сообщение объясняет, что случилось и что сделать дальше.

export const NOT_LINKED =
  'Откройте бота и нажмите /start — так Telegram свяжет ваш аккаунт. После этого вернитесь сюда.';

export const NOT_AN_EMPLOYEE =
  'Вас нет в списке сотрудников. Попросите администратора добавить вас и откройте приложение снова.';

export const DEACTIVATED =
  'Ваш доступ отключён. Если это ошибка, обратитесь к администратору.';

export const SIGNATURE_REJECTED =
  'Не удалось подтвердить, что запрос пришёл из Telegram. Откройте приложение из бота заново.';

export const PHOTO_REJECTED = 'Кадр не принят. Снимите ещё раз.';

export const STORAGE_UNAVAILABLE =
  'Хранилище кадров недоступно, отметку сейчас принять нельзя. Сообщите администратору.';

export const NO_OPEN_SHIFT = 'Открытой смены нет. Сначала отметьте приход.';

export const NO_SHIFT_THAT_DAY =
  'За этот день отметки нет — КПД привязан к смене.';

export const DAY_NOT_FINISHED =
  'День ещё не завершён — нажмите «Завершить день».';

export const DAY_ALREADY_MARKED =
  'День уже отмечен. Отметиться можно один раз в сутки — следующая отметка завтра.';

// Автозакрытие не отработало ночью, и вчерашняя смена всё ещё открыта. Пока её
// не завершить, сегодняшний день отметить нельзя: смена одна на день.
export const unfinishedShift = (isoDate: string): string => {
  // Дата приходит как `YYYY-MM-DD` из колонки `workDate`, а человеку в этом
  // проекте её показывают как ДД.ММ.ГГГГ — как в «Активности» и в контрактах.
  const [year, month, day] = isoDate.split('-');
  return `Не завершена смена за ${day}.${month}.${year}. Завершите её — и сможете отметить сегодняшний день.`;
};

export const reportSaved = 'КПД сохранён, спасибо.';

export const reportTooShort = (minLength: number): string =>
  `Опишите день хотя бы в ${minLength} символах.`;

export const checkinDone = (time: string): string => `Приход отмечен, ${time}`;

export const alreadyOpen = (time: string): string =>
  `Смена уже открыта с ${time}`;

export const checkoutDone = (time: string): string => `День завершён, ${time}`;

// Тексты бота.
export const BOT_MENU_BUTTON = 'Отметить день';

export const BOT_DAY_PROMPT = 'Откройте приложение и отметьте день.';

export const BOT_MORNING_FOLLOWUP =
  'Вчера день не был завершён. Во сколько вы ушли и что успели?\n\nОтветьте одним сообщением — я допишу это в тот день.';

export const BOT_REPORT_SAVED = 'Записал в тот день. Спасибо.';

export const BOT_REMINDER_CHECKIN =
  'Доброе утро. Отметьте приход в приложении — это два тапа.';

export const BOT_REMINDER_CHECKOUT =
  'Смена ещё открыта. Завершите день и опишите, что сделали.';
