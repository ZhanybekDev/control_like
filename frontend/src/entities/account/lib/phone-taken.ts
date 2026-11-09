import { ApiError } from '@/shared/api'

// Код тела 409, которым сервер отказывает записать номер другого действующего
// сотрудника (`PhoneTakenException`). Номер — ключ входа, двойник запер бы обоих.
const PHONE_TAKEN = 'PHONE_TAKEN'

/** Отказ «номер уже у другого действующего сотрудника». */
export function isPhoneTakenError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) return false
  const body = error.body
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    (body as { code: unknown }).code === PHONE_TAKEN
  )
}
