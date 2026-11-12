/**
 * Обязательное уведомление: при входе человек видит его модальным окном и
 * закрывает только кнопкой «Сделал». Получатели — по должностям и/или
 * поимённо, только с логином на сайте.
 */
/** `zoom` — Zoom-встреча: личная ссылка вместо «Сделал», отчёт из Zoom. */
export type NoticeKind = 'regular' | 'zoom'

export interface MandatoryNotice {
  id: number
  kind: NoticeKind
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
  /** Начало и конец Zoom-встречи (из Zoom); у обычных — `null`. */
  startsAt: string | null
  endsAt: string | null
  /** Когда забран отчёт Zoom об участниках; `null` — ещё нет. */
  zoomReportAt: string | null
  zoomReportError: string | null
  /** Сколько получателей и сколько из них нажали «Сделал» (Zoom — были на встрече). */
  total: number
  acked: number
  /** Zoom: сколько перешли по личной ссылке. */
  clicked: number
}

export interface NoticeRecipient {
  accountId: number
  fullName: string | null
  position: string | null
  pssiName: string | null
  phone: string | null
  /** Когда нажал «Сделал»; `null` — ещё нет. */
  ackedAt: string | null
  /** Zoom: когда перешёл по личной ссылке; `null` — не переходил. */
  clickedAt: string | null
  /** Zoom: был на встрече по отчёту Zoom; у обычных — `null`. */
  attended: boolean | null
}

export interface NoticeDetail {
  notice: MandatoryNotice
  recipients: NoticeRecipient[]
}

/** То, что человек ещё не принял, — для модального окна при входе. */
export interface PendingNotice {
  id: number
  kind: NoticeKind
  title: string
  body: string
  linkUrl: string | null
  createdAt: string
  startsAt: string | null
  endsAt: string | null
}

export interface CreateNoticePayload {
  kind: NoticeKind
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
