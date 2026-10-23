/**
 * Узел оргструктуры — должность в подразделении и тот, кто её занимает.
 *
 * Зеркалит `backend/src/org/dto/org-node.dto.ts`. Узел — ДОЛЖНОСТЬ, а не
 * человек: подчинение идёт между должностями, поэтому смена руководителя не
 * оставляет его отдел сиротами — место остаётся, и преемник его занимает.
 * Место персональное: на нём один человек или никого — тогда это вакансия.
 */
export interface OrgNode {
  id: number
  /** `null` — корень: директор либо должность, которую ещё не подвесили. */
  parentId: number | null
  title: string
  pssiName: string
  /** Сколько подчинённых должностей — по должностям, а не по людям. `0` — раскрывать нечего. */
  childCount: number
  /** Кто занимает должность; `null` — вакансия. */
  holder: OrgHolder | null
}

/** Человек на должности — то, что сервер отдаёт про коллегу любому авторизованному. */
export interface OrgHolder {
  id: number
  fullName: string | null
  /** `null` — сотрудник скрыл Instagram от коллег. */
  username: string | null
  /** Подразделение на сегодня: командировка уже учтена сервером. */
  pssiName: string
  /** Выключенный сотрудник место не освобождает — показывается приглушённым. */
  isActive: boolean
  hasAvatar: boolean
  /** Метка кэша аватара — без неё браузер показывал бы прежнее фото. */
  updatedAt: string
  /** Название роли логина; `null` — спрашивающему её видеть не положено. */
  roleName: string | null
  homePssiName?: string
  secondedTo?: string | null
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

export interface OrgNodeMetrics {
  positionId: number
  /** Задачи того, кто стоит на этой должности; у вакансии — нули. */
  own: TaskCount
  /** Держатель плюс все должности под ним на любой глубине. */
  subtree: TaskCount
}

/** Успех оповещения: когда ушло и когда можно повторить. */
export interface NudgeResult {
  sentAt: string
  nextAllowedAt: string
}

export interface OrgSecondment {
  sourcePositionId: number | null
  targetPositionId: number | null
  positionTitle: string | null
  homePssiName: string
  secondedTo: string
  holder: OrgHolder
  metrics: TaskCount | null
}

export interface ProjectedOrgNode extends OrgNode {
  projection?: 'secondment' | 'secondment-group'
  metrics?: TaskCount | null
}
