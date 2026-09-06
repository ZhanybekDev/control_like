/**
 * Кыргызские тексты отметки рабочего дня.
 *
 * Зеркалит `attendance/attendance.texts.ts` — русский там остаётся исходным:
 * его правят, когда меняется смысл, и тогда правку сюда переносят руками.
 * Тест `attendance.texts.spec.ts` следит, чтобы наборы не разошлись по составу.
 */

export const NOT_LINKED =
  'Ботту ачып, /start басыңыз — ошондо Telegram аккаунтуңузду байлайт. Андан кийин бул жерге кайтыңыз.';

export const NOT_AN_EMPLOYEE =
  'Сиз кызматкерлердин тизмесинде жоксуз. Администраторго кошууну өтүнүп, тиркемени кайра ачыңыз.';

export const DEACTIVATED =
  'Сиздин уруксатыңыз өчүрүлгөн. Бул ката болсо, администраторго кайрылыңыз.';

export const SIGNATURE_REJECTED =
  'Сурам Telegram аркылуу келгенин ырастоо мүмкүн болбоду. Тиркемени боттон кайра ачыңыз.';

export const PHOTO_REJECTED = 'Кадр кабыл алынган жок. Кайра тартыңыз.';

export const STORAGE_UNAVAILABLE =
  'Кадрларды сактагыч жеткиликсиз, азыр белгини кабыл алууга болбойт. Администраторго билдириңиз.';

export const NO_OPEN_SHIFT = 'Ачык смена жок. Адегенде келүүнү белгилеңиз.';

export const NO_SHIFT_THAT_DAY = 'Бул күнү белги жок — ЭАК сменага байланган.';

export const DAY_NOT_FINISHED =
  'Күн аяктаган жок — «Күндү аяктоо» баскычын басыңыз.';

export const DAY_ALREADY_MARKED =
  'Күн белгиленген. Күнүнө бир жолу белгилөөгө болот — кийинки белгилөө эртең.';

export const unfinishedShift = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year} үчүн смена аяктаган жок. Аны аяктаңыз — ошондо бүгүнкү күндү белгилей аласыз.`;
};

export const reportSaved = 'ЭАК сакталды, рахмат.';

export const reportTooShort = (minLength: number): string =>
  `Күндү жок дегенде ${minLength} белги менен сүрөттөңүз.`;

export const checkinDone = (time: string): string =>
  `Келүү белгиленди, ${time}`;

export const alreadyOpen = (time: string): string =>
  `Смена ${time} баштап ачык`;

export const checkoutDone = (time: string): string => `Күн аяктады, ${time}`;

export const BOT_MENU_BUTTON = 'Күндү белгилөө';

export const BOT_DAY_PROMPT = 'Тиркемени ачып, күндү белгилеңиз.';

export const BOT_MORNING_FOLLOWUP =
  'Кечээ күн аякталган эмес. Саат канчада кеттиңиз жана эмне жасап үлгүрдүңүз?\n\nБир билдирүү менен жооп бериңиз — мен аны ошол күнгө жазып коём.';

export const BOT_REPORT_SAVED = 'Ошол күнгө жаздым. Рахмат.';

export const BOT_REMINDER_CHECKIN =
  'Кайырдуу таң. Тиркемеде келүүнү белгилеңиз — бул эки басуу.';

export const BOT_REMINDER_CHECKOUT =
  'Смена дагы ачык. Күндү аяктап, эмне кылганыңызды жазыңыз.';
