/**
 * Обязательное уведомление: при входе человек видит его модальным окном и
 * закрывает только кнопкой «Сделал». Получатели — по должностям и/или
 * поимённо, только с логином на сайте.
 */
export interface MandatoryNotice {
  id: number
  title: string
  body: string
  linkUrl: string | null
  positions: string[]
  /** Сотрудники, выбранные поимённо (id карточек). */
  accountIds: number[]
  createdAt: string
  /** Снято — больше никому не показывается. */
  archivedAt: string | null
  createdBy: string | null
  /** Сколько получателей и сколько из них нажали «Сделал». */
  total: number
  acked: number
}

export interface NoticeRecipient {
  accountId: number
  fullName: string | null
  position: string | null
  pssiName: string | null
  phone: string | null
  /** Когда нажал «Сделал»; `null` — ещё нет. */
  ackedAt: string | null
}

export interface NoticeDetail {
  notice: MandatoryNotice
  recipients: NoticeRecipient[]
}

/** То, что человек ещё не принял, — для модального окна при входе. */
export interface PendingNotice {
  id: number
  title: string
  body: string
  linkUrl: string | null
  createdAt: string
}

export interface CreateNoticePayload {
  title: string
  body: string
  linkUrl: string | null
  positions: string[]
  accountIds: number[]
}

/** Кого можно выбрать получателем поимённо. */
export interface NoticeCandidate {
  accountId: number
  fullName: string | null
  position: string | null
  pssiName: string | null
}
