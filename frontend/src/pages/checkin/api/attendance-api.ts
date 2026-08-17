import { ENV } from '@/shared/config'

export interface ShiftView {
  checkinTime: string
  duration: string
  flags: string[]
}

export interface StateView {
  screen: 'checkin' | 'open'
  employee: { fullName: string }
  shift: ShiftView | null
}

export interface CheckinResult {
  screen: 'open'
  message: string
  shift: ShiftView
}

export interface CheckoutResult {
  screen: 'done'
  message: string
  summary: { checkinTime: string; checkoutTime: string; duration: string }
}

export class AttendanceError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'AttendanceError'
    this.status = status
  }
}

const INIT_DATA_HEADER = 'X-Init-Data'

/**
 * Отдельный клиент, а не общий `shared/api`: тот шлёт cookie-сессию Control Like, а
 * здесь личность подтверждает подпись Telegram — сотрудник в веб-интерфейс не залогинен.
 */
function url(path: string): string {
  return `${ENV.apiBaseUrl}/attendance${path}`
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text()
  const body: unknown = text === '' ? null : safeJson(text)

  if (!response.ok) {
    throw new AttendanceError(messageOf(body, response.status), response.status)
  }
  return body as T
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function messageOf(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message
    if (typeof message === 'string') return message
    if (Array.isArray(message) && message.every((item) => typeof item === 'string')) {
      return message.join('; ')
    }
  }
  if (status === 401) return 'Откройте приложение из бота заново — подпись устарела.'
  if (status >= 500) return 'Сервер не ответил. Попробуйте через минуту.'
  return `Запрос не прошёл (код ${status}).`
}

export async function fetchState(initData: string): Promise<StateView> {
  return parse<StateView>(
    await fetch(url('/state'), { headers: { [INIT_DATA_HEADER]: initData } }),
  )
}

export async function sendCheckin(initData: string, photo: Blob): Promise<CheckinResult> {
  const form = new FormData()
  form.append('photo', photo, 'checkin.jpg')

  return parse<CheckinResult>(
    await fetch(url('/checkin'), {
      method: 'POST',
      headers: { [INIT_DATA_HEADER]: initData },
      body: form,
    }),
  )
}

export async function sendCheckout(initData: string, report: string): Promise<CheckoutResult> {
  return parse<CheckoutResult>(
    await fetch(url('/checkout'), {
      method: 'POST',
      headers: { [INIT_DATA_HEADER]: initData, 'Content-Type': 'application/json' },
      body: JSON.stringify({ report }),
    }),
  )
}
