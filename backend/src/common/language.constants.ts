/**
 * Языки, на которых система говорит с сотрудником.
 *
 * Зеркалит `LANGUAGES` из `frontend/src/shared/i18n/config.ts`: значение
 * приходит с сайта и уходит в бота, поэтому списки обязаны совпадать буквально.
 */
export const LANGUAGES = ['ru', 'ky'] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'ru';

export const LANGUAGE_MESSAGE = 'Язык должен быть "ru" или "ky".';

/**
 * Приводит хранимое значение к языку.
 *
 * В базе колонка строковая, и старые строки могли не знать про язык вовсе —
 * такие говорят по-русски, как и раньше.
 */
export function toLanguage(value: string | null | undefined): Language {
  return LANGUAGES.includes(value as Language)
    ? (value as Language)
    : DEFAULT_LANGUAGE;
}
