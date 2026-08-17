// Состояние контракта считает СЕРВЕР и присылает готовым. Здесь его не
// пересчитывают: браузер живёт в зоне пользователя, а срок — по Бишкеку, и
// «осталось 0 дней» в интерфейсе разошлось бы с текстом уведомления.
export type ContractStatus =
  | 'upcoming'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'terminated'

export interface EmploymentContract {
  id: number
  accountId: number
  // Данные сотрудника подставлены сервером из его карточки, а не скопированы в
  // контракт: переименование сотрудника видно здесь сразу.
  fullName: string | null
  pin: string | null
  position: string | null
  pssiName: string
  isAccountActive: boolean
  number: string | null
  startDate: string
  endDate: string
  terminatedOn: string | null
  terminationReason: string | null
  note: string | null
  status: ContractStatus
  // 0 — срок кончается сегодня, отрицательное — уже кончился.
  daysLeft: number
  createdAt: string
}

export interface CreateContractPayload {
  accountId: number
  startDate: string
  endDate: string
  number?: string | null
  note?: string | null
}

export interface UpdateContractPayload {
  startDate?: string
  endDate?: string
  number?: string | null
  note?: string | null
}

export interface TerminateContractPayload {
  terminatedOn: string
  terminationReason?: string | null
}
