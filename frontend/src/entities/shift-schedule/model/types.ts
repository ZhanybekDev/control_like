export interface ShiftSchedule {
  id: number
  /** Название подразделения — то же значение, что в account.pssiName. */
  subdivision: string
  workdayStart: string
  workdayEnd: string
  autoCloseHours: number
}

export interface ShiftSchedulePayload {
  workdayStart: string
  workdayEnd: string
  autoCloseHours: number
}
