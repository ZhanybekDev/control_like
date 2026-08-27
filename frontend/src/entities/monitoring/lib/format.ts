import { APP_TIME_ZONE } from '@/shared/lib'
import type { RemindCommentsOutcome, RemindResult } from '../model/types'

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

// Grouped count for likes/comments, e.g. 12345 → "12 345".
export function formatCount(value: number): string {
  return value.toLocaleString('ru-RU')
}

// Итог напоминания о посте. Недоставленные сообщения показываются рядом с
// отправленными: «Отправлено: 3» из пяти читалось бы как полный успех.
export function formatRemindResult(result: RemindResult): string {
  return result.failed > 0
    ? `Отправлено: ${result.recipients}, не доставлено: ${result.failed}.`
    : `Отправлено: ${result.recipients}`
}

// Итог напоминания о комментарии. «Никому не ушло» имеет три разные причины, и
// показывать их одинаково значило бы врать: «все написали» — успех, а «пост не
// проверялся» — повод нажать «Обновить».
export function formatCommentsOutcome(outcome: RemindCommentsOutcome): string {
  switch (outcome.status) {
    case 'sent': {
      const parts = [`Отправлено: ${outcome.recipients}`]
      if (outcome.failed > 0) {
        parts.push(`не доставлено: ${outcome.failed}`)
      }
      if (outcome.unreachable > 0) {
        parts.push(`без чата с ботом: ${outcome.unreachable}`)
      }
      return `${parts.join(', ')}.`
    }
    case 'everyone-commented':
      return 'Все прокомментировали — напоминать некому.'
    case 'never-checked':
      return 'Пост ещё не проверялся — сначала нажмите «Обновить».'
    case 'nobody-reachable':
      return `Напомнить некому: ни у кого из ${outcome.nonCommenters} нет чата с ботом.`
    case 'nobody-subscribed':
      return `Не прокомментировали: ${outcome.nonCommenters}, но их роли отписаны от напоминаний о комментариях.`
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
