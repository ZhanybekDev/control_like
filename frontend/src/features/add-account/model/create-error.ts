import { ApiError } from '@/shared/api'
import { isLoginTakenError, isPhoneTakenError } from '@/entities/account'

/**
 * Что показать, когда сервер отказал в заведении карточки.
 *
 * Дубликат может проскочить мимо проверки на клиенте (устаревший кэш, гонка),
 * поэтому 409 переводится в тот же локализованный текст, а не в серверную
 * строку. Но 409 бывает разным, и у двух видов свой код:
 * - `PHONE_TAKEN` — номер уже записан у действующего сотрудника;
 * - `LOGIN_TAKEN` — ключ входа занят чужим Telegram-хэндлом или логином без
 *   карточки; карточки с таким Instagram-логином при этом нет, и «уже есть в
 *   списке» было бы неправдой.
 * Прочие ошибки показываются как есть.
 */
export type CreateAccountErrorText =
  | { kind: 'key'; key: 'fields.phoneTaken' | 'fields.loginTaken' | 'accounts.add.duplicate' }
  | { kind: 'raw'; message: string }

export function createAccountErrorText(error: Error): CreateAccountErrorText {
  if (isPhoneTakenError(error)) return { kind: 'key', key: 'fields.phoneTaken' }
  if (isLoginTakenError(error)) return { kind: 'key', key: 'fields.loginTaken' }
  if (error instanceof ApiError && error.status === 409) {
    return { kind: 'key', key: 'accounts.add.duplicate' }
  }
  return { kind: 'raw', message: error.message }
}
