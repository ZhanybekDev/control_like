import { ENV } from '@/shared/config'

/** Свой КПД за день. Зеркало серверного `MyDay`. */
export interface MyDay {
  day: string
  report: string | null
  reportFormat: 'text' | 'doc'
  editedByAdmin: boolean
}

export interface StateView {
  employee: { fullName: string }
  today: MyDay
}

export class KpdError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'KpdError'
    this.status = status
  }
}

const INIT_DATA_HEADER = 'X-Init-Data'

/**
 * Отдельный клиент, а не общий `shared/api`: тот шлёт cookie-сессию Control Like, а
 * здесь личность подтверждает подпись Telegram — сотрудник в веб-интерфейс не залогинен.
 */
function url(path: string): string {
  return `${ENV.apiBaseUrl}/kpd${path}`
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text()
  const body: unknown = text === '' ? null : safeJson(text)

  if (!response.ok) {
    throw new KpdError(messageOf(body, response.status), response.status)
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

/**
 * Написать КПД за сегодня.
 *
 * Обычный текст, а не документ редактора: в Mini App поле простое — набирать
 * разметку с телефона неудобно, а серверу текст подходит так же.
 */
export async function sendReport(
  initData: string,
  report: string,
): Promise<MyDay> {
  return parse<MyDay>(
    await fetch(url('/report'), {
      method: 'PUT',
      headers: { [INIT_DATA_HEADER]: initData, 'Content-Type': 'application/json' },
      body: JSON.stringify({ report }),
    }),
  )
}
