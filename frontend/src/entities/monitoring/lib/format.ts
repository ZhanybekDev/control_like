import { i18next } from '@/shared/i18n'
import { APP_TIME_ZONE } from '@/shared/lib'
import type { RemindCommentsOutcome } from '../model/types'

// Short RU date+time in Bishkek time for "last checked" labels, e.g. "13.06 18:42".
export function formatCheckedAt(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Grouped count for comments, e.g. 12345 → "12 345".
export function formatCount(value: number): string {
  return value.toLocaleString('ru-RU')
}

// Итог напоминания о комментарии. «Никому не ушло» имеет три разные причины, и
// показывать их одинаково значило бы врать: «все написали» — успех, а «пост не
// проверялся» — повод нажать «Обновить».
export function formatCommentsOutcome(outcome: RemindCommentsOutcome): string {
  switch (outcome.status) {
    case 'sent': {
      const parts = [
        i18next.t('monitoring.remindOutcome.sent', { recipients: outcome.recipients }),
      ]
      if (outcome.failed > 0) {
        parts.push(i18next.t('monitoring.remindOutcome.failed', { failed: outcome.failed }))
      }
      if (outcome.unreachable > 0) {
        parts.push(
          i18next.t('monitoring.remindOutcome.unreachable', {
            unreachable: outcome.unreachable,
          }),
        )
      }
      return `${parts.join(', ')}.`
    }
    case 'everyone-commented':
      return i18next.t('monitoring.remindOutcome.everyoneCommented')
    case 'never-checked':
      return i18next.t('monitoring.remindOutcome.neverChecked')
    case 'nobody-reachable':
      return i18next.t('monitoring.remindOutcome.nobodyReachable', {
        nonCommenters: outcome.nonCommenters,
      })
    case 'nobody-subscribed':
      return i18next.t('monitoring.remindOutcome.nobodySubscribed', {
        nonCommenters: outcome.nonCommenters,
      })
  }
}

// Красным подсвечиваются только настоящие неполадки: «все написали» — хорошая
// новость, а недоставленные сообщения и недосягаемые люди — нет.
export function isCommentsOutcomeProblem(
  outcome: RemindCommentsOutcome,
): boolean {
  return outcome.status === 'sent'
    ? outcome.failed > 0 || outcome.unreachable > 0
    : outcome.status !== 'everyone-commented'
}
