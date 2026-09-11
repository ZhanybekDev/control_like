/**
 * Узел оргструктуры — то, что сервер отдаёт про коллегу любому авторизованному.
 *
 * Зеркалит `backend/src/org/dto/org-node.dto.ts`. Против справочника здесь есть
 * должность и нет контактов: пирамида отвечает на вопрос «кто чем занимается»,
 * а телефон с Telegram остаются за правом `accounts.view`.
 */
export interface OrgNode {
  id: number
  /** `null` — корень: директор либо тот, кому руководителя ещё не проставили. */
  managerId: number | null
  fullName: string | null
  /** `null` — сотрудник скрыл Instagram от коллег. */
  username: string | null
  position: string | null
  /** Подразделение на сегодня: командировка уже учтена сервером. */
  pssiName: string
  isActive: boolean
  hasAvatar: boolean
  /** Метка кэша аватара — без неё браузер показывал бы прежнее фото. */
  updatedAt: string
  /** Название роли логина; `null` — спрашивающему её видеть не положено. */
  roleName: string | null
  /** Сколько прямых подчинённых. `0` — раскрывать нечего. */
  childCount: number
}

/** Пара «сделано / всего». */
export interface TaskCount {
  done: number
  total: number
}

export interface OrgNodeMetrics {
  accountId: number
  /** Задачи, выданные лично этому человеку. */
  own: TaskCount
  /** Он сам плюс все, кто под ним на любой глубине. */
  subtree: TaskCount
}

/** Успех оповещения: когда ушло и когда можно повторить. */
export interface NudgeResult {
  sentAt: string
  nextAllowedAt: string
}
