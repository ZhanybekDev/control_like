export interface Cabinet {
  id: number
  number: string
  name: string
  /** Сколько сотрудников сидит в кабинете. */
  memberCount: number
  parentId?: number | null
}

export interface CabinetPayload {
  number: string
  name: string
  parentId?: number | null
}

export interface CabinetAuditEntry {
  id: string
  kind: 'parent' | 'membership'
  operation: 'create' | 'update' | 'delete'
  actorId: number
  actorLogin: string
  changedAt: string
  subject: {
    id: number
    number?: string
    name?: string
    username?: string
    fullName?: string | null
  }
  oldCabinet: { id: number; number: string; name: string } | null
  newCabinet: { id: number; number: string; name: string } | null
}
