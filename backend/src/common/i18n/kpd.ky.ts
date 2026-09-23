/**
 * Кыргызские тексты ежедневного КПД.
 *
 * Зеркалит `kpd/kpd.texts.ts` — русский там остаётся исходным: его правят, когда
 * меняется смысл, и тогда правку сюда переносят руками. Тест `kpd-texts.spec.ts`
 * следит, чтобы наборы не разошлись по составу.
 */

export const NOT_LINKED =
  'Ботту ачып, /start басыңыз — ошондо Telegram аккаунтуңузду байлайт. Андан кийин бул жерге кайтыңыз.';

export const NOT_AN_EMPLOYEE =
  'Сиз кызматкерлердин тизмесинде жоксуз. Администраторго кошууну өтүнүп, тиркемени кайра ачыңыз.';

export const DEACTIVATED =
  'Сиздин уруксатыңыз өчүрүлгөн. Бул ката болсо, администраторго кайрылыңыз.';

export const SIGNATURE_REJECTED =
  'Сурам Telegram аркылуу келгенин ырастоо мүмкүн болбоду. Тиркемени боттон кайра ачыңыз.';

export const FUTURE_DAY = 'ЭАКты бүгүнкү же өткөн күн үчүн жазууга болот.';

export const NO_REPORT_THAT_DAY = 'Бул күнгө ЭАК жазылган эмес.';

export const reportSaved = 'ЭАК сакталды, рахмат.';

export const reportTooShort = (minLength: number): string =>
  `Күндү жок дегенде ${minLength} белги менен сүрөттөңүз.`;

export const BOT_MENU_BUTTON = 'ЭАК жазуу';

export const BOT_DAY_PROMPT = 'Тиркемени ачып, бүгүнкү күнгө ЭАК жазыңыз.';

export const BOT_REMINDER_KPD =
  'Жумуш күнү аяктап баратат. Бүгүнкү күнгө ЭАК жазыңыз — эмне үлгүрдүңүз.\n\nУшул билдирүүгө түз жооп берсеңиз болот.';

export const BOT_REPORT_SAVED = 'Бүгүнкү күнгө жаздым. Рахмат.';

export const BOT_REPORT_UPDATED = 'Бүгүнкү ЭАКты жаңырттым. Рахмат.';

export const BOT_ALREADY_REPORTED =
  'Бүгүнкү күнгө ЭАК буга чейин жазылган. Аны өзгөртүү үчүн тиркемени ачыңыз.';
