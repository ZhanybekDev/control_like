// Состояние контракта считает СЕРВЕР и присылает готовым. Здесь его не
// пересчитывают: браузер живёт в зоне пользователя, а срок — по Бишкеку, и
// «осталось 0 дней» в интерфейсе разошлось бы с текстом уведомления.
export type ContractStatus =
  | 'upcoming'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'terminated'

// Одно продление контракта: срок был таким, стал таким. Отдельный документ —
// дополнительное соглашение, его номер живёт здесь, а не перезаписывает номер
// основного договора.
export interface ContractExtension {
  id: number
  previousEndDate: string
  newEndDate: string
  number: string | null
  note: string | null
  createdAt: string
}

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
  // История продлений, от старого к новому. Пустая, пока не продлевали.
  extensions: ContractExtension[]
  createdAt: string
}

// Продление меняет только срок: человек тот же, заводить его заново не нужно.
// Раньше продление шло через создание второго контракта и требовало ПИН с
// районом — у строк из кадрового списка их нет, и форма не отправлялась.
export interface ExtendContractPayload {
  newEndDate: string
  number?: string | null
  note?: string | null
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
