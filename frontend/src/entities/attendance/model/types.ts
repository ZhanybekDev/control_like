// Зеркало серверного `AttendanceScreen` (backend/src/attendance/attendance-screen.ts).
// Один перечень на оба входа — Telegram и сайт: два набора состояний разъехались
// бы, и человек видел бы «день отмечен», пока бот просит у него КПД.
export type AttendanceScreen = 'checkin' | 'open' | 'awaiting_report' | 'done'

export interface MyShift {
  // Календарный день смены в зоне приложения — день ПРИХОДА, а не ухода.
  workDate: string
  checkinTime: string
  checkoutTime: string | null
  duration: string
  hasReport: boolean
  flags: string[]
}

export interface MyDay {
  screen: AttendanceScreen
  shift: MyShift | null
}

export interface MyDayAction extends MyDay {
  message: string
}
