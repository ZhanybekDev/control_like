/** Вид блока: руководство (имя в блоке), подразделение, территориальные ПССИ. */
export type OrgUnitKind = 'leadership' | 'unit' | 'territorial'

/**
 * Блок оргструктуры — подразделение: «Директор», «Заместитель директора»,
 * управление, отдел, сектор. Чем ниже блок, тем ниже звание. Состав блока —
 * все с его должностями, все из его подразделений и люди поимённо; человек
 * может стоять в нескольких блоках.
 */
export interface OrgUnit {
  id: number
  name: string
  /** Перевод названия на русский / кыргызский; `null` — показывается `name`. */
  labelRu?: string | null
  labelKy?: string | null
  kind: OrgUnitKind
  /** «Все с этой должностью» — должности из «Конфигурации». */
  positions: string[]
  /** «Всё подразделение» — подразделения из «Конфигурации». */
  subdivisions: string[]
  parentId: number | null
  sortOrder: number
  staffQuota: number | null
  /** Функциональные обязанности подразделения; `null` — не заданы. */
  duties: string | null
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
}

/** Человек блока и почему он в нём (причин может быть несколько). */
export interface OrgUnitPerson extends OrgPerson {
  byPosition: boolean
  bySubdivision: boolean
  /** Добавлен поимённо. */
  pinned: boolean
}

/** Действующий сотрудник и в каких блоках он стоит. */
export interface OrgCandidate extends OrgPerson {
  unitIds: number[]
  unitNames: string[]
}

export interface CreateOrgUnitPayload {
  name: string
  kind: 'leadership' | 'unit'
  positions: string[]
  subdivisions?: string[]
  parentId: number | null
  staffQuota?: number | null
  /** Пустой текст или `null` — очистить. */
  duties?: string | null
  /** Перевод названия; пустой текст или `null` — убрать. */
  labelRu?: string | null
  labelKy?: string | null
}

export type UpdateOrgUnitPayload = Partial<
  CreateOrgUnitPayload & { sortOrder: number }
>

/** Чьих людей показать: блока или ПССИ. */
export type OrgPeopleTarget =
  | { kind: 'unit'; id: number }
  | { kind: 'subdivision'; id: number }
