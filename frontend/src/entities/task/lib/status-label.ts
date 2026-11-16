import type { TFunction } from 'i18next'
import { i18next } from '@/shared/i18n'
import type { TaskStatus } from '../model/types'

/**
 * Подпись статуса на языке сайта.
 *
 * Сам статус — русская строка из базы, по ней сравнивают права и просрочку,
 * поэтому значение не переводится; переводится только то, что видит человек.
 * В компоненте передавайте `t` из `useTranslation()` — подпись перерисуется при
 * смене языка; вне React хватит глобального `i18next.t`.
 */
export function taskStatusLabel(
  status: TaskStatus,
  t: TFunction = i18next.t,
): string {
  return t(`tasks.status.${status}`, { defaultValue: status })
}
