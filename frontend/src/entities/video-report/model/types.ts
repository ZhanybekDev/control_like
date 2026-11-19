/**
 * Видеоотчёт о выезде. Зеркало серверного `VideoReportView`
 * (`.claude/plans/video-reports-api-contract.md`).
 *
 * `startedAt` — серверное время старта сессии записи: оно же впечатано в кадр.
 * `mediaDeletedAt` — видео удалили после закрытия дела; строка выезда (время,
 * адрес, дело, GPS) остаётся.
 */
export interface VideoReportView {
  id: string
  workDate: string
  startedAt: string
  caseId: number
  caseNumber: string
  caseClosedAt: string | null
  region: string
  locality: string
  street: string
  latitude: number
  longitude: number
  accuracyM: number
  durationMs: number
  sizeBytes: number
  mediaDeletedAt: string | null
}

/** Видеоотчёт в списке руководства: с сотрудником и его ПССИ. */
export interface AdminVideoReportView extends VideoReportView {
  accountId: number
  fullName: string
  pssiName: string
}

/** Свой день: видео за день и цель на день. */
export interface MyVideoDay {
  day: string
  target: number
  reports: VideoReportView[]
}

/**
 * Сессия записи: сервер фиксирует время старта и номер дела до того, как
 * открылась камера. Загрузка принимается только по её `token`.
 */
export interface RecordingSession {
  token: string
  startedAt: string
  expiresInMs: number
  caseNumber: string
}

/** Адрес выезда — то, что впечатывается в кадр. */
export interface VideoReportAddress {
  region: string
  locality: string
  street: string
}

/**
 * Координаты выезда. Обязательны: без геопозиции видео не снимается, а сервер
 * загрузку без них отвергает (422 `POSITION_REQUIRED`).
 */
export interface VideoReportCoordinates {
  latitude: number
  longitude: number
  accuracyM: number
}

export interface SubmitVideoReportInput {
  token: string
  video: Blob
  address: VideoReportAddress
  coordinates: VideoReportCoordinates
}

export type VideoReportMediaKind = 'video' | 'poster'

/**
 * Фильтры руководства — общие у списка и карты выездов. Пустое значение —
 * фильтра нет (у карты день всегда задан).
 */
export interface VideoReportFilterFields {
  day: string
  pssi: string
  caseNumber: string
}

/** Фильтры постраничного списка руководства. */
export interface AdminVideoReportFilters extends VideoReportFilterFields {
  offset: number
  limit: number
}

/** Фильтры карты выездов: всегда один день, без постраничности. */
export type VideoVisitMapFilters = VideoReportFilterFields

export interface AdminVideoReportPage {
  items: AdminVideoReportView[]
  total: number
}

/** Ответ `GET /video-reports/map`: все выезды дня по времени старта. */
export interface VideoVisitMap {
  day: string
  items: AdminVideoReportView[]
}

/** Ответ `PATCH /video-cases/:id`. */
export interface VideoCaseState {
  id: number
  number: string
  closedAt: string | null
  closedBy: string | null
}
