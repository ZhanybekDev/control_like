import { DEFAULT_LANGUAGE, isLanguage, type Language } from './config'

const STORAGE_KEY = 'control-like:language'

/**
 * Выбранный язык из браузера.
 *
 * Локальная запись — не кэш профиля, а самостоятельный ответ на вопрос «на
 * каком языке рисовать первый кадр»: профиль приезжает запросом, а меню и
 * заголовки нужны раньше. С сервером она сходится при переключении — оно
 * пишет в оба места сразу.
 */
export function loadLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isLanguage(stored) ? stored : DEFAULT_LANGUAGE
  } catch {
    // Хранилище недоступно (приватный режим) — начинаем с русского.
    return DEFAULT_LANGUAGE
  }
}

/** Был ли выбор сделан вообще: пока нет — язык подскажет профиль сотрудника. */
export function hasStoredLanguage(): boolean {
  try {
    return isLanguage(localStorage.getItem(STORAGE_KEY))
  } catch {
    return false
  }
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // Хранилище недоступно — язык работает, просто не переживёт перезаход.
  }
}
