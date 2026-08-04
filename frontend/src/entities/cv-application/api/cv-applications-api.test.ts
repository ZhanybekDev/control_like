import { afterEach, describe, expect, it, vi } from 'vitest'
import { cvApplicationsApi } from './cv-applications-api'
import type { CreateCvApplicationPayload } from '../model/types'

const payload = {
  lastName: 'Иванова',
  firstName: 'Айгерим',
  phone: '+996509311322',
} as unknown as CreateCvApplicationPayload

function stubFetch(status = 201) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ id: 1 }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

afterEach(() => vi.unstubAllGlobals())

describe('cvApplicationsApi.submit', () => {
  it('should_send_the_answers_and_the_photo_as_two_multipart_parts', async () => {
    const calls = stubFetch()
    const photo = new File(['bytes'], 'photo.jpg', { type: 'image/jpeg' })

    await cvApplicationsApi.submit(payload, photo)

    const body = calls[0].init.body as FormData
    expect(calls[0].url).toContain('/cv-applications')
    expect(calls[0].init.method).toBe('POST')
    expect(JSON.parse(body.get('payload') as string)).toEqual(payload)
    expect(body.get('photo')).toBe(photo)
  })

  it('should_leave_the_content_type_to_the_browser_so_the_boundary_is_set', async () => {
    const calls = stubFetch()
    await cvApplicationsApi.submit(
      payload,
      new File(['bytes'], 'photo.jpg', { type: 'image/jpeg' }),
    )
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers['Content-Type']).toBeUndefined()
  })
})
