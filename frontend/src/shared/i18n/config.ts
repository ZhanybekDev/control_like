/**
 * Языки интерфейса. Русский — язык, на котором приложение написано и который
 * остаётся исходным текстом; кыргызский — второй государственный.
 */
export const LANGUAGES = ['ru', 'ky'] as const

export type Language = (typeof LANGUAGES)[number]

export const DEFAULT_LANGUAGE: Language = 'ru'

/** Как язык называется на себе самом — так подписи в переключателе понятны всем. */
export const LANGUAGE_LABELS: Record<Language, string> = {
  ru: 'Русский',
  ky: 'Кыргызча',
}

/**
 * Локаль для `Intl`: даты, месяцы и числа обязаны переключаться вместе с
 * интерфейсом, иначе кыргызская страница печатает русские названия месяцев.
 */
export const INTL_LOCALES: Record<Language, string> = {
  ru: 'ru-RU',
  ky: 'ky-KG',
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && LANGUAGES.includes(value as Language)
}
