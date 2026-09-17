/**
 * Узел оргструктуры — должность в подразделении и те, кто её занимает.
 *
 * Зеркалит `backend/src/org/dto/org-node.dto.ts`. Узел — ДОЛЖНОСТЬ, а не
 * человек: подчинение идёт между должностями, поэтому смена руководителя не
 * оставляет его отдел сиротами — место остаётся, и преемник его занимает. На
 * должности может стоять несколько человек или никого — тогда это вакансия.
 */
export interface OrgNode {
  id: number
  /** `null` — корень: директор либо должность, которую ещё не подвесили. */
  parentId: number | null
  title: string
  pssiName: string
  /** Сколько подчинённых должностей — по должностям, а не по людям. `0` — раскрывать нечего. */
  childCount: number
  /** Кто занимает должность; пустой список — вакансия. */
  holders: OrgHolder[]
}

/** Человек на должности — то, что сервер отдаёт про коллегу любому авторизованному. */
export interface OrgHolder {
  id: number
  fullName: string | null
  /** `null` — сотрудник скрыл Instagram от коллег. */
  username: string | null
  /** Подразделение на сегодня: командировка уже учтена сервером. */
  pssiName: string
  isActive: boolean
  hasAvatar: boolean
  /** Метка кэша аватара — без неё браузер показывал бы прежнее фото. */
  updatedAt: string
  /** Название роли логина; `null` — спрашивающему её видеть не положено. */
  roleName: string | null
}

/** Сотрудник, которого в дереве нет: должность в карточке не проставлена. */
export interface OrgUnplaced {
  id: number
  fullName: string | null
  pssiName: string
}

/** Что нужно, чтобы завести вакантную должность. */
export interface CreatePositionPayload {
  title: string
  pssiName: string
  parentId: number | null
}

/** Пара «сделано / всего». */
export interface TaskCount {
  done: number
  total: number
}

/** Задачи одного человека на должности. */
export interface OrgHolderMetrics extends TaskCount {
  accountId: number
}

export interface OrgNodeMetrics {
  positionId: number
  /** По каждому, кто стоит на этой должности; вакансия — пустой список. */
  holders: OrgHolderMetrics[]
  /** Люди на должности плюс все должности под ней на любой глубине. */
  subtree: TaskCount
}

/** Успех оповещения: когда ушло и когда можно повторить. */
export interface NudgeResult {
  sentAt: string
  nextAllowedAt: string
}
