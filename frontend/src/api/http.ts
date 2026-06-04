const BASE_URL = import.meta.env.VITE_API_BASE_URL

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface NestErrorBody {
  message?: string | string[]
  error?: string
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as NestErrorBody
    if (Array.isArray(body.message)) {
      return body.message.join(', ')
    }
    if (typeof body.message === 'string') {
      return body.message
    }
    if (typeof body.error === 'string') {
      return body.error
    }
  } catch {
    // response had no JSON body — fall through to the generic message
  }
  return `Request failed with status ${response.status}`
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const hasBody = body !== undefined
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    },
    credentials: 'include',
    body: hasBody ? JSON.stringify(body) : undefined,
  })

  if (!response.ok) {
    throw new ApiError(response.status, await extractErrorMessage(response))
  }

  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

export const apiGet = <T>(path: string): Promise<T> => request<T>('GET', path)
export const apiPost = <T>(path: string, body: unknown): Promise<T> =>
  request<T>('POST', path, body)
export const apiPatch = <T>(path: string, body: unknown): Promise<T> =>
  request<T>('PATCH', path, body)
export const apiDelete = (path: string): Promise<void> => request<void>('DELETE', path)
