/** Черновик → запланирована → отправляется → отправлена. Отмена возвращает в черновик. */
export type MailingStatus = 'draft' | 'scheduled' | 'sending' | 'sent'

/** «Всем сотрудникам» либо «выбранным ролям и подразделениям» — выбор всегда явный. */
export type MailingAudienceKind = 'all' | 'filtered'

export interface Mailing {
  id: number
  title: string
  body: string
  audienceKind: MailingAudienceKind
  roleCodes: string[]
  subdivisions: string[]
  status: MailingStatus
  scheduledAt: string | null
  sentAt: string | null
  /** Кого рассылка касается. */
  audienceCount: number
  /** Из них те, у кого есть чат с ботом: остальным написать некуда. */
  reachableCount: number
  sentCount: number
  /** Сколько сообщений Telegram не принял — это не то же самое, что «нет чата». */
  failedCount: number
  createdAt: string
}

export interface SaveMailingPayload {
  title: string
  body: string
  audienceKind: MailingAudienceKind
  roleCodes: string[]
  subdivisions: string[]
  /**
   * Дата и время ровно так, как их ввёл человек — момент из них собирает сервер
   * по зоне приложения. Отправить отсюда готовый момент значило бы промахнуться
   * на шесть часов у того, кто зашёл из другой зоны.
   */
  scheduledDate: string | null
  scheduledTime: string | null
}

export interface Placeholder {
  token: string
  hint: string
  /** Без обязательной подстановки письмо теряет смысл — сервер такой текст не примет. */
  required: boolean
}

/** Текст системного письма: встроенный либо переписанный администратором. */
export interface MailingTemplate {
  code: string
  /** Код рассылки — по нему тексты группируются: у договоров их два. */
  mailing: string
  name: string
  hint: string
  /** Что уходит сейчас. */
  body: string
  /** Встроенный текст, к нему возвращает «Вернуть исходный». */
  defaultBody: string
  custom: boolean
  placeholders: Placeholder[]
}

/** Во сколько уходит системное письмо. */
export interface MailingScheduleRow {
  mailing: string
  name: string
  hint: string
  /** Время сейчас, `ЧЧ:ММ` по Бишкеку. */
  sendAt: string
  /** Время из каталога — к нему возвращает «Вернуть исходное». */
  defaultTime: string
  custom: boolean
}

/** Почему у строки нет времени: по часам, по графику смен или отправкой вручную. */
export type MailingTrigger = 'time' | 'shift-schedule' | 'manual'

/** Строка единого списка: и встроенная рассылка, и своя. */
export interface MailingRow {
  id: string
  kind: 'builtin' | 'custom'
  name: string
  hint: string
  /** У договоров два текста, у остальных встроенных один, у своей — ни одного. */
  texts: MailingTemplate[]
  schedule: MailingScheduleRow | null
  trigger: MailingTrigger
  /** Статус, счётчики и аудитория своей рассылки; у встроенной — null. */
  custom: Mailing | null
}
