import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { DEFAULT_LANGUAGE, INTL_LOCALES, type Language } from './config'
import { loadLanguage } from './storage'
import ru from './locales/ru.json'
import ky from './locales/ky.json'

/**
 * Инициализация переводов.
 *
 * Каталоги лежат в бандле, а не грузятся по сети: их два, вместе они весят
 * десятки килобайт, а отдельный запрос за словарём означал бы кадр без текста
 * на каждой странице.
 */
void i18next.use(initReactI18next).init({
  resources: {
    ru: { translation: ru },
    ky: { translation: ky },
  },
  lng: loadLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: {
    // React экранирует сам; двойное экранирование ломает кавычки в подписях.
    escapeValue: false,
  },
})

export { i18next }
export {
  DEFAULT_LANGUAGE,
  INTL_LOCALES,
  LANGUAGES,
  LANGUAGE_LABELS,
  isLanguage,
  type Language,
} from './config'
export { hasStoredLanguage, loadLanguage, saveLanguage } from './storage'
export { useIntlLocale } from './use-intl-locale'

/** Локаль `Intl` для текущего языка — для дат и чисел вне React-компонентов. */
export function currentIntlLocale(): string {
  return INTL_LOCALES[(i18next.language as Language) ?? DEFAULT_LANGUAGE]
}
