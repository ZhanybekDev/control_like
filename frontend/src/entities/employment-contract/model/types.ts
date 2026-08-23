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
  // Данные человека — собственные поля контракта, а не ссылка на сотрудника:
  // контрактника в системе нет. ПИН и район пусты у строк, перенесённых из
  // кадрового списка, — в нём их не было.
  fullName: string
  pin: string | null
  position: string | null
  district: string | null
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
  fullName: string
  pin: string
  position: string
  district: string
  startDate: string
  endDate: string
  number?: string | null
  note?: string | null
}

export interface UpdateContractPayload {
  fullName?: string
  pin?: string
  position?: string
  district?: string
  startDate?: string
  endDate?: string
  number?: string | null
  note?: string | null
}

export interface TerminateContractPayload {
  terminatedOn: string
  terminationReason?: string | null
}
