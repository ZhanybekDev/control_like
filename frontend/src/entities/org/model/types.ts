/** Вид блока: руководство (имя в блоке), подразделение, территориальные ПССИ. */
export type OrgUnitKind = 'leadership' | 'unit' | 'territorial'

/**
 * Блок оргструктуры — подразделение: «Директор», «Заместитель директора»,
 * управление, отдел, сектор. Люди ЦА сидят в блоках; ПССИ — внутри блока
 * «Территориальные подразделения» по своему подразделению.
 */
export interface OrgUnit {
  id: number
  name: string
  kind: OrgUnitKind
  /**
   * Должности блока из «Конфигурации»: сотрудник ЦА с такой должностью стоит
   * в блоке сам. Должность у нескольких блоков — люди с ней закрепляются.
   */
  positions: string[]
  parentId: number | null
  sortOrder: number
  staffQuota: number | null
  /** Действующие люди в самом блоке, без подчинённых блоков. */
  ownCount: number
  /** Имя единственного человека в блоке руководства — пишется в блоке. */
  holderName: string | null
}

/** ПССИ из «Конфигурации» с областью и числом людей. */
export interface TerritorialUnit {
  id: number
  name: string
  regionId: number | null
  regionName: string | null
  count: number
}

export interface OrgPerson {
  accountId: number
  fullName: string | null
  position: string | null
  pssiName: string | null
  hasAvatar: boolean
  updatedAt: string
  /** Закреплён вручную, а не стоит по должности. */
  pinned: boolean
}

/** Сотрудник ЦА и где он стоит сейчас — по должности или закреплению. */
export interface OrgCandidate extends OrgPerson {
  orgUnitId: number | null
  orgUnitName: string | null
  /** У скольких блоков его должность: 0 — ни у одного, 2+ — спорная. */
  titleUnits: number
}

export interface CreateOrgUnitPayload {
  name: string
  kind: 'leadership' | 'unit'
  positions: string[]
  parentId: number | null
  staffQuota?: number | null
}

export type UpdateOrgUnitPayload = Partial<
  CreateOrgUnitPayload & { sortOrder: number }
>

/** Чьих людей показать: блока или ПССИ. */
export type OrgPeopleTarget =
  | { kind: 'unit'; id: number }
  | { kind: 'subdivision'; id: number }
