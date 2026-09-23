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

/** Ответа не было вовсе: обрыв связи или таймаут, а не отказ сервера. */
export const NO_ANSWER = 0

export class KpdError extends Error {
  readonly status: number

  /**
   * Текст прислал сервер — его и показываем: он объясняет отказ по делу
   * («опишите день хотя бы в 30 символах»). Всё остальное описывает страница
   * своими словами: сервер отвечает по-русски, а Mini App двуязычный, и
   * технические `message` человеку показывать нельзя.
   */
  readonly fromServer: boolean

  constructor(message: string, status: number, fromServer: boolean) {
    super(message)
    this.name = 'KpdError'
    this.status = status
    this.fromServer = fromServer
  }
}

const INIT_DATA_HEADER = 'X-Init-Data'

/**
 * Сколько ждём ответа.
 *
 * Оборвавшаяся мобильная связь не даёт ни ответа, ни ошибки: `fetch` ждёт
 * молча, а человек смотрит на «Отправляю…» и не знает, дошёл КПД или нет.
 */
const TIMEOUT_MS = 15_000

/**
 * Отдельный клиент, а не общий `shared/api`: тот шлёт cookie-сессию Control Like, а
 * здесь личность подтверждает подпись Telegram — сотрудник в веб-интерфейс не залогинен.
 */
function url(path: string): string {
  return `${ENV.apiBaseUrl}/kpd${path}`
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url(path), {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (cause) {
    // Таймаут и потерянная сеть для человека одно и то же: ответа нет, и что
    // стало с КПД — неизвестно. Причина остаётся в `message` для отладки.
    throw new KpdError(String(cause), NO_ANSWER, false)
  }
  return parse<T>(response)
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text()
  const body: unknown = text === '' ? null : safeJson(text)

  if (!response.ok) {
    const explained = serverMessageOf(body)
    throw explained === null
      ? new KpdError(`HTTP ${response.status}`, response.status, false)
      : new KpdError(explained, response.status, true)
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

function serverMessageOf(body: unknown): string | null {
  if (body === null || typeof body !== 'object' || !('message' in body)) {
    return null
  }
  const message = (body as { message: unknown }).message
  if (typeof message === 'string') return message
  if (Array.isArray(message) && message.every((item) => typeof item === 'string')) {
    return message.join('; ')
  }
  return null
}

export async function fetchState(initData: string): Promise<StateView> {
  return request<StateView>('/state', {
    headers: { [INIT_DATA_HEADER]: initData },
  })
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
  return request<MyDay>('/report', {
    method: 'PUT',
    headers: {
      [INIT_DATA_HEADER]: initData,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ report }),
  })
}
