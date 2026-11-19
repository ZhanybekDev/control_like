/**
 * Обязательное уведомление: при входе человек видит его модальным окном и
 * закрывает только кнопкой «Сделал». Получатели — по должностям и/или
 * поимённо, только с логином на сайте.
 */
/** `zoom` — Zoom-встреча: личная ссылка вместо «Сделал», отчёт из Zoom. */
export type NoticeKind = 'regular' | 'zoom'

/** Ответ на сверку состава ПССИ. */
export type NoticeAnswer = 'confirmed' | 'mismatch'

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
  /** Заголовок и текст на кыргызском; `null` — без перевода. */
  titleKy: string | null
  bodyKy: string | null
  /** Сверка состава: получатель видит сотрудников своего ПССИ и отвечает, верен ли список. */
  pssiRoster: boolean
  /** Сверка состава: ответили «Есть расхождения». */
  mismatched: number
}

export interface NoticeRecipient {
  accountId: number
  fullName: string | null
  position: string | null
  pssiName: string | null
  phone: string | null
  /** Когда нажал «Сделал»; `null` — ещё нет. */
  ackedAt: string | null
  /** Ответ на сверку состава; `null` — не ответил или вопроса нет. */
  answer: NoticeAnswer | null
  /** Zoom: когда перешёл по личной ссылке; `null` — не переходил. */
  clickedAt: string | null
  /** Сверка: когда последний раз прислал правки к списку; `null` — не присылал. */
  rosterChangesAt: string | null
  /** Zoom: был на встрече по отчёту Zoom; у обычных — `null`. */
  attended: boolean | null
}

export interface NoticeDetail {
  notice: MandatoryNotice
  recipients: NoticeRecipient[]
}

/** Сотрудник в списке состава ПССИ. */
/**
 * Командировка сотрудника из списка: `out` — наш, работает в другом ПССИ;
 * `in` — из другого ПССИ, работает у нас. `pssiName` — второй ПССИ; даты ISO.
 */
export interface RosterSecondment {
  direction: 'out' | 'in'
  pssiName: string
  from: string
  until: string | null
}

export interface RosterEntry {
  accountId: number
  fullName: string | null
  position: string | null
  phone: string | null
  secondment: RosterSecondment | null
}

interface PendingNoticeBase {
  id: number
  kind: NoticeKind
  title: string
  body: string
  titleKy: string | null
  bodyKy: string | null
  linkUrl: string | null
  createdAt: string
  startsAt: string | null
  endsAt: string | null
}

/**
 * То, что человек ещё не принял, — для модального окна при входе. У сверки
 * состава — ПССИ получателя и его действующие сотрудники.
 */
export type PendingNotice = PendingNoticeBase &
  (
    | { pssiRoster: true; pssiName: string; roster: RosterEntry[] }
    | { pssiRoster: false; pssiName: null; roster: null }
  )

export interface CreateNoticePayload {
  kind: NoticeKind
  title: string
  body: string
  titleKy: string | null
  bodyKy: string | null
  pssiRoster: boolean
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

/** Правки старшего к списку его ПССИ — уходят на сервер вместе со скачиванием Word. */
export interface RosterChangesPayload {
  removed: number[]
  seconded: { accountId: number; pssiName: string }[]
  /** `position` — значение справочника; `phone` — «+996XXXXXXXXX» или `null`. */
  added: { fullName: string; position: string; phone: string | null }[]
}
