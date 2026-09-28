export interface Cabinet {
  id: number
  number: string
  name: string
  /** Сколько сотрудников сидит в кабинете. */
  memberCount: number
}

export interface CabinetPayload {
  number: string
  name: string
}
