import { ENV } from '@/shared/config'

export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

interface RequestOptions {
  signal?: AbortSignal
}

function buildUrl(path: string): string {
  return `${ENV.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`
}

function extractErrorMessage(body: unknown): string | null {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message
    if (typeof message === 'string') return message
    if (Array.isArray(message) && message.every((m) => typeof m === 'string')) {
      return message.join('; ')
    }
  }
  if (body && typeof body === 'object' && 'error' in body) {
    const error = (body as { error: unknown }).error
    if (typeof error === 'string') return error
  }
  return null
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  const text = await response.text()
  const body: unknown = text.length > 0 ? safeParseJson(text) : null

  if (!response.ok) {
    const message =
      extractErrorMessage(body) ?? `Request failed with status ${response.status}`
    throw new ApiError(message, response.status, body)
  }
  return body as T
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const hasBody = body !== undefined
  const response = await fetch(buildUrl(path), {
    method,
    headers: {
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    },
    credentials: 'include',
    body: hasBody ? JSON.stringify(body) : undefined,
    signal: options.signal,
  })
  return handleResponse<T>(response)
}

export const apiGet = <T>(path: string, options?: RequestOptions): Promise<T> =>
  request<T>('GET', path, undefined, options)
export const apiPost = <T>(path: string, body: unknown, options?: RequestOptions): Promise<T> =>
  request<T>('POST', path, body, options)
export const apiPatch = <T>(path: string, body: unknown, options?: RequestOptions): Promise<T> =>
  request<T>('PATCH', path, body, options)
export const apiDelete = (path: string, options?: RequestOptions): Promise<void> =>
  request<void>('DELETE', path, undefined, options)
