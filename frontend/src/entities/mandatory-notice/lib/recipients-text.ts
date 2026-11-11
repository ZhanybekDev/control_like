import type { NoticeRecipient } from '../model/types'

/**
 * Список людей текстом — чтобы скопировать и отправить в чат или
 * мессенджер: заголовок, затем нумерованные строки «ФИО — должность,
 * подразделение, телефон».
 */
export function recipientsText(
  heading: string,
  people: readonly NoticeRecipient[],
  noName: string,
): string {
  const lines = people.map((person, index) => {
    const details = [person.position, person.pssiName, person.phone]
      .filter((value): value is string => Boolean(value))
      .join(', ')
    const name = person.fullName ?? noName
    return `${index + 1}. ${name}${details === '' ? '' : ` — ${details}`}`
  })
  return [heading, ...lines].join('\n')
}
