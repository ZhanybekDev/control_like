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

export const NO_OPEN_SHIFT = 'Открытой смены нет. Сначала отметьте приход.';

export const STORAGE_UNAVAILABLE =
  'Хранилище кадров недоступно, отметку сейчас принять нельзя. Сообщите администратору.';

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
