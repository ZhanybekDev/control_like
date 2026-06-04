import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, apiPost } from './client'

function mockFetch(status: number, body: unknown): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(text, { status, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
}

describe('api client', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should return parsed json on success', async () => {
    mockFetch(200, { id: 1, username: 'john' })
    const result = await apiGet<{ id: number; username: string }>('/accounts/1')
    expect(result).toEqual({ id: 1, username: 'john' })
  })

  it('should throw ApiError with nest array message', async () => {
    mockFetch(400, { message: ['username must not be empty', 'invalid'] })
    await expect(apiPost('/accounts', {})).rejects.toMatchObject({
      status: 400,
      message: 'username must not be empty; invalid',
    })
    await expect(apiPost('/accounts', {})).rejects.toBeInstanceOf(ApiError)
  })

  it('should return undefined on 204', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const result = await apiGet<void>('/health')
    expect(result).toBeUndefined()
  })
})
