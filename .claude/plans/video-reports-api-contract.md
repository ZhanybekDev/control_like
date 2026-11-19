# API-контракт видеоотчётов (обязателен для бэкенда и фронтенда)

Все пути — под глобальным префиксом `/api` (как остальные маршруты). Даты — ISO-строки; `day`/`workDate` — `ГГГГ-ММ-ДД` в зоне приложения.

## Общие типы

```ts
interface VideoReportView {
  id: string            // uuid
  workDate: string      // 'ГГГГ-ММ-ДД' — день старта записи
  startedAt: string     // ISO, серверное время старта сессии (оно же на кадре)
  caseId: number
  caseNumber: string    // нормализованный номер
  caseClosedAt: string | null
  region: string
  locality: string
  street: string
  latitude: number      // обязательны с 2026-11-18 (план video-visits-map)
  longitude: number
  accuracyM: number
  durationMs: number
  sizeBytes: number
  mediaDeletedAt: string | null   // видео удалено (строка выезда осталась)
}

interface AdminVideoReportView extends VideoReportView {
  accountId: number
  fullName: string
  pssiName: string
}
```

Коды конфликтов (тело 409 — `{ statusCode: 409, code, message }`): `CASE_CLOSED`, `SESSION_USED`, `CASE_OPEN` (удаление видео незакрытого дела).

## Судисполнитель (без прав, только свой аккаунт из сессии)

- `POST /video-reports/me/sessions` — тело `{ caseNumber: string }` → `201 { token: string, startedAt: string, expiresInMs: number, caseNumber: string }`.
  Ошибки: 403 — не судисполнитель; 422 — пустой номер; 409 `CASE_CLOSED`.
- `POST /video-reports/me/sessions/:token/video` — `multipart/form-data`: `file` (видео), `region`, `locality`, `street`, `latitude`, `longitude`, `accuracyM` (строками; обязательны). → `201 VideoReportView`.
  Ошибки: 403 — чужая/поддельная сессия или не судисполнитель; 410 — сессия истекла; 409 `SESSION_USED`; 422 — нет координат (`{ code: 'POSITION_REQUIRED' }`, проверяется до перекодирования), длительность > 31 с, нет видеодорожки, область не из справочника; 413 — файл больше 40 МБ; 400 — лишние поля (в т.ч. `caseNumber`), кривые координаты (пусто, вне диапазона, широта без долготы).
- `GET /video-reports/me?day=ГГГГ-ММ-ДД` (по умолчанию сегодня) → `{ day: string, target: number, reports: VideoReportView[] }` (по `startedAt` по возрастанию).
- `GET /video-reports/me/:id/video` и `GET /video-reports/me/:id/poster` — поток (`video/mp4` с Range / `image/jpeg`), только свои; удалённое видео → 404.

## КПД

- `GET /kpd/me`, `GET /kpd/me/day` → `MyDay` получает поле `mode: 'text' | 'video'` (`'video'` — судисполнитель).
- `PUT /kpd/me/report` судисполнителю → 422 с понятным текстом.

## Руководство (права роли)

- `GET /video-reports?day=&accountId=&case=&pssi=&limit=&offset=` — `videoReports.view` → `{ items: AdminVideoReportView[], total: number }`; `limit` 1–50 (по умолчанию 20), сортировка: `startedAt` по убыванию. `case` нормализуется как номер дела; `pssi` — значение подразделения сотрудника.
- `GET /video-reports/map?day=&pssi=&case=` — `videoReports.view` → `{ day: string, items: AdminVideoReportView[] }`: все выезды дня без постраничности, по `startedAt` по возрастанию; `day` обязателен (иначе 400); больше `MAP_POINTS_MAX` (10 000) → 422 `{ statusCode: 422, code: 'MAP_TOO_MANY', message }`. Фильтры — как у списка. План — `.claude/plans/video-visits-map.md`.
- `GET /video-reports/:id/video`, `GET /video-reports/:id/poster` — `videoReports.view`, поток.
- `PATCH /video-cases/:id` — тело `{ closed: boolean }` — `videoReports.manage` → `{ id: number, number: string, closedAt: string | null, closedBy: string | null }`.
- `DELETE /video-reports/:id/media` — `videoReports.delete` → 204; дело не закрыто → 409 `CASE_OPEN`; уже удалено → 204 (идемпотентно).

## Права

Раздел `videoReports` («Видеоотчёты»): `videoReports.view`, `videoReports.manage`, extra `videoReports.delete`.
