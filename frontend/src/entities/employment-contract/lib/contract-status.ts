import { i18next } from '@/shared/i18n'
import type { ContractStatus } from '../model/types'

// Только отображение: подпись, цвет и человеческая фраза про остаток. Дат этот
// модуль не считает — `status` и `daysLeft` приходят посчитанными с сервера.

// Ключи перевода, а не подписи: таблица нужна и вне React (сортировки,
// фильтры), где `t()` недоступен, а язык меняется без её пересоздания.
export const CONTRACT_STATUS_LABEL_KEYS: Record<ContractStatus, string> = {
  upcoming: 'contracts.status.upcoming',
  active: 'contracts.status.active',
  expiring: 'contracts.status.expiring',
  expired: 'contracts.status.expired',
  terminated: 'contracts.status.terminated',
}

// Классы бейджа. Просроченный — единственный красный: если красным подсветить и
// «истекает», глаз перестанет отличать «надо решить в этом месяце» от «человек
// уже работает без договора».
export const CONTRACT_STATUS_CLASSES: Record<ContractStatus, string> = {
  upcoming: 'border-border bg-muted text-muted-foreground',
  active: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  expiring: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  expired: 'border-destructive/50 bg-destructive/15 text-destructive',
  terminated: 'border-border bg-muted text-muted-foreground',
}

/**
 * Остаток срока словами.
 *
 * Ноль и отрицательные значения — не «осталось 0 дней»: это два разных факта, и
 * кадровику важно различать «сегодня последний день» и «просрочка неделю».
 */
export function remainingLabel(status: ContractStatus, daysLeft: number): string {
  if (status === 'terminated') return '—'
  if (status === 'upcoming') return i18next.t('contracts.remaining.notStarted')
  if (daysLeft < 0) {
    return i18next.t('contracts.remaining.overdue', { count: Math.abs(daysLeft) })
  }
  if (daysLeft === 0) return i18next.t('contracts.remaining.lastDay')
  return i18next.t('contracts.remaining.days', { count: daysLeft })
}
