import { useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_LANGUAGE,
  hasStoredLanguage,
  isLanguage,
  saveLanguage,
  type Language,
} from '@/shared/i18n'
import { useMyAccount, useUpdateMyAccount } from '@/entities/account'

/**
 * Текущий язык и его смена.
 *
 * Смена делает три вещи сразу: перерисовывает интерфейс, запоминает выбор в
 * браузере и отправляет его в карточку сотрудника. Последнее — не дубль:
 * по языку из карточки бот решает, на чём писать напоминания.
 */
export function useLanguage(): {
  language: Language
  setLanguage: (language: Language) => void
} {
  const { i18n } = useTranslation()
  const { data: account } = useMyAccount()
  const update = useUpdateMyAccount()

  const language = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE

  const setLanguage = useCallback(
    (next: Language) => {
      if (next === language) return
      void i18n.changeLanguage(next)
      saveLanguage(next)
      // Служебный логин без карточки сотрудника менять нечему — бот ему и не
      // пишет, а интерфейс уже переключён.
      if (account) update.mutate({ language: next })
    },
    [account, i18n, language, update],
  )

  return { language, setLanguage }
}

/**
 * Язык из карточки сотрудника — для устройства, на котором выбор ещё не делали.
 *
 * Локальный выбор главнее: человек, переключивший язык в этом браузере, не
 * должен получить обратно кыргызский только потому, что так стоит в карточке.
 */
export function useLanguageFromProfile(): void {
  const { i18n } = useTranslation()
  const { data: account } = useMyAccount()
  const stored = account?.language

  useEffect(() => {
    if (stored === undefined || hasStoredLanguage()) return
    if (stored === i18n.language) return
    void i18n.changeLanguage(stored)
  }, [i18n, stored])
}
