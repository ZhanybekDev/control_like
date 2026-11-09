import { hasConflictCode } from '@/shared/api'

// Коды тела 409, которыми сервер отказывает записать карточку.
// `PhoneTakenException`: номер — ключ входа, двойник среди действующих запер бы
// обоих. `LoginTakenException`: ключ логина (Telegram-хэндл, иначе
// Instagram-логин) уже у другого человека — чужая карточка или логин без неё.
const PHONE_TAKEN = 'PHONE_TAKEN'
const LOGIN_TAKEN = 'LOGIN_TAKEN'

/** Отказ «номер уже у другого действующего сотрудника». */
export function isPhoneTakenError(error: unknown): boolean {
  return hasConflictCode(error, PHONE_TAKEN)
}

/** Отказ «ключ логина уже у другого сотрудника». */
export function isLoginTakenError(error: unknown): boolean {
  return hasConflictCode(error, LOGIN_TAKEN)
}
