import { ENV, clearObservedAccess } from '@/shared/config'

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

// Invoked on a code-less 401 (an expired app session, as opposed to the
// Instagram-session 401 which carries a `code`). The app registers a handler
// that clears the session so the router redirects to /login.
let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

/** Полный адрес API — для `<img src>`, `<video src>` и XHR загрузки частей. */
export function apiUrl(path: string): string {
  return buildUrl(path)
}

function hasCode(body: unknown): boolean {
  return typeof body === 'object' && body !== null && 'code' in body
}

function buildUrl(path: string): string {
  return `${ENV.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`
}

/** Объяснение отказа из тела ответа сервера; null — сервер его не дал. */
export function extractErrorMessage(body: unknown): string | null {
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
    // A 401 without a `code` is an expired app session (the IG-session 401
    // carries a code). Let the app clear the session and redirect to login.
    if (response.status === 401 && !hasCode(body)) {
      clearObservedAccess()
      unauthorizedHandler?.()
    }
    const message = extractErrorMessage(body) ?? `Request failed with status ${response.status}`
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
export const apiPut = <T>(path: string, body: unknown, options?: RequestOptions): Promise<T> =>
  request<T>('PUT', path, body, options)
export const apiDelete = (path: string, options?: RequestOptions): Promise<void> =>
  request<void>('DELETE', path, undefined, options)

/**
 * DELETE, который переживает закрытие страницы (`keepalive`): его отправляют на
 * `pagehide`, когда обычный запрос браузер уже обрывает. Ответа ждать некому —
 * страницы к тому моменту нет, поэтому и отказ здесь не обрабатывается: для
 * того, что так и не удалилось, у сервера своя уборка.
 */
export function apiDeleteOnPageExit(path: string): void {
  fetch(buildUrl(path), {
    method: 'DELETE',
    credentials: 'include',
    keepalive: true,
  }).catch(() => undefined)
}

// Multipart upload (e.g. an avatar). The browser sets the multipart Content-Type
// with its boundary, so we must NOT set it ourselves.
export async function apiUpload<T>(
  path: string,
  formData: FormData,
  options: RequestOptions = {},
): Promise<T> {
  const response = await fetch(buildUrl(path), {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'include',
    body: formData,
    signal: options.signal,
  })
  return handleResponse<T>(response)
}
