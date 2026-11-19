/**
 * Коды отказов 409 видеоотчётов — те же строки, что экспортирует сервер
 * (`backend/src/video-reports/video-reports.constants.ts`). Интерфейс
 * показывает по ним свой текст на языке пользователя, а не серверную строку.
 */
export const VIDEO_REPORT_CONFLICT = {
  /** Дело закрыто — по нему видео не принимаются. */
  caseClosed: 'CASE_CLOSED',
  /** Это видео по сессии уже принято. */
  sessionUsed: 'SESSION_USED',
  /** Удалять можно только видео закрытого дела. */
  caseOpen: 'CASE_OPEN',
} as const

/**
 * Код отказа 422 карты выездов: за день выездов больше, чем сервер отдаёт
 * одним ответом (`MAP_POINTS_MAX`). Та же строка, что на сервере.
 */
export const VIDEO_REPORT_MAP_TOO_MANY = 'MAP_TOO_MANY'

/**
 * Худшая точность геопозиции, которую принимает сервер, м: зеркало
 * `MAX_ACCURACY_M` в `backend/src/video-reports/dto/submit-video-report.dto.ts`.
 * Грубее — это уже не координата выезда, а догадка по IP (компьютер без GPS и
 * Wi-Fi): такое видео сервер отверг бы 400, но уже после съёмки и загрузки.
 */
export const VIDEO_REPORT_MAX_ACCURACY_M = 100_000

/** Длины полей — по колонкам `video_case` и `video_report` на сервере. */
export const VIDEO_REPORT_FIELD_LIMITS = {
  caseNumber: 64,
  region: 100,
  locality: 150,
  street: 200,
} as const

/** Страница списка руководства; сервер принимает `limit` до 50. */
export const ADMIN_VIDEO_REPORTS_PAGE_SIZE = 20
