import { useTranslation } from 'react-i18next'
import { DEFAULT_LANGUAGE, INTL_LOCALES, isLanguage } from './config'

/**
 * Локаль для `toLocaleDateString` и прочего `Intl` — меняется вместе с языком
 * интерфейса.
 */
export function useIntlLocale(): string {
  const { i18n } = useTranslation()
  return INTL_LOCALES[isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE]
}
